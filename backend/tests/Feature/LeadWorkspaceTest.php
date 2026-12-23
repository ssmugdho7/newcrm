<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CrmNotification;
use App\Models\CustomerAccount;
use App\Models\CustomerFile;
use App\Models\CustomField;
use App\Models\CustomFieldValue;
use App\Models\Lead;
use App\Models\LeadSource;
use App\Models\LeadStatus;
use App\Models\RecordActivity;
use App\Models\RecordNote;
use App\Models\Task;
use App\Models\User;
use App\Support\Permissions;
use App\Support\Phrases;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/** Leads as in the legacy CRM: counters, filters, file, bulk changes, junk, contact notes, files and what converting takes along. */
class LeadWorkspaceTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;

    private User $seller;

    protected function setUp(): void
    {
        parent::setUp();
        $this->admin = User::factory()->create(['role' => UserRole::Admin, 'name' => 'Ana Admin']);
        $this->seller = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [], 'name' => 'Sam Seller']);
        LeadStatus::query()->firstOrCreate(['key' => 'new'], ['name' => 'New', 'color' => '#336699', 'position' => 1, 'outcome' => 'open']);
        LeadStatus::query()->firstOrCreate(['key' => 'won'], ['name' => 'Won', 'color' => '#336699', 'position' => 8, 'outcome' => 'won']);
        LeadStatus::query()->firstOrCreate(['key' => 'lost'], ['name' => 'Lost', 'color' => '#336699', 'position' => 9, 'outcome' => 'lost']);
        LeadSource::query()->firstOrCreate(['key' => 'referral'], ['name' => 'Referral', 'position' => 1]);
    }

    private function as(User $user): static
    {
        $this->app['auth']->forgetGuards();

        return $this->withToken($user->createToken('feature-test')->plainTextToken);
    }

    private function lead(string $name, array $values = []): Lead
    {
        $lead = Lead::factory()->create(['name' => $name, 'status' => 'new', 'source' => 'referral']);
        $lead->forceFill($values)->save();

        return $lead;
    }

    /** @return list<string> */
    private function names(User $user, string $query): array
    {
        return $this->as($user)->getJson("/api/v1/leads?{$query}")->assertOk()->collect('data')->pluck('name')->all();
    }

    public function test_the_counters_filters_and_file_follow_what_each_person_sees(): void
    {
        $old = $this->lead('Old Barn', ['created_at' => now()->subDays(40), 'value_cents' => 900000, 'city' => 'Miami', 'tags' => ['Roof', 'VIP']]);
        $old->assignees()->attach($this->seller);
        $this->lead('Fresh Kitchen', ['value_cents' => 100000, 'city' => 'Naples', 'last_contacted_at' => now(), 'is_public' => true]);
        $this->lead('Gone Bath', ['status' => 'lost']);
        $this->lead('Spam', ['junk_at' => now()]);
        $this->lead('Bought Deck', ['status' => 'won']);

        $summary = $this->as($this->admin)->getJson('/api/v1/leads/summary')->assertOk()
            ->assertJsonPath('data.total', 4)->assertJsonPath('data.states.current', 3)->assertJsonPath('data.states.lost', 1)->assertJsonPath('data.states.junk', 1)
            ->assertJsonPath('data.states.cold', 1)->assertJsonPath('data.states.unassigned', 1)->assertJsonPath('data.tags', ['Roof', 'VIP']);
        $this->assertSame(['count' => 2, 'value_cents' => 1000000], collect($summary->json('data.statuses'))->firstWhere('key', 'new') ? array_intersect_key(collect($summary->json('data.statuses'))->firstWhere('key', 'new'), ['count' => 1, 'value_cents' => 1]) : []);

        $this->assertSame(['Bought Deck', 'Fresh Kitchen', 'Old Barn'], $this->names($this->admin, 'state=current'));
        $this->assertSame(['Spam'], $this->names($this->admin, 'state=junk'));
        // A status shows what its counter counts, so junk stays out of it.
        $this->assertEqualsCanonicalizing(['Fresh Kitchen', 'Old Barn'], $this->names($this->admin, 'status=new'));
        $this->assertSame(['Old Barn'], $this->names($this->admin, 'state=cold'));
        $this->assertSame(['Old Barn'], $this->names($this->admin, 'tag=VIP'));
        $this->assertSame(['Fresh Kitchen'], $this->names($this->admin, 'place=naples'));
        $this->assertSame(['Old Barn'], $this->names($this->admin, 'value_from=500000'));
        $this->assertSame(['Old Barn'], $this->names($this->admin, "member={$this->seller->id}"));
        $this->assertSame(['Old Barn'], $this->names($this->admin, 'created_to='.now()->subDays(30)->toDateString()));
        $this->assertSame(['Old Barn', 'Fresh Kitchen'], array_slice($this->names($this->admin, 'sort=value&direction=desc'), 0, 2));

        // A colleague sees their own and the public ones, in the list, the counters and the file.
        $this->assertSame(['Fresh Kitchen', 'Old Barn'], $this->names($this->seller, 'state=current'));
        $this->as($this->seller)->getJson('/api/v1/leads/summary')->assertJsonPath('data.total', 2)->assertJsonPath('data.states.junk', 0);
        $rows = $this->as($this->seller)->getJson('/api/v1/leads')->json('data');
        $this->assertSame([false, true], array_column($rows, 'can_update'));
        $file = $this->as($this->seller)->get('/api/v1/leads/export')->assertOk()->getContent();
        $this->assertStringContainsString('Old Barn', $file);
        $this->assertStringContainsString('9000.00', $file);
        $this->assertStringNotContainsString('Bought Deck', $file);
    }

    public function test_many_leads_change_at_once_and_ones_the_person_only_sees_stay(): void
    {
        $mine = $this->lead('Mine', ['tags' => ['Roof']]);
        $mine->assignees()->attach($this->seller);
        $public = $this->lead('Public', ['is_public' => true]);
        $hidden = $this->lead('Hidden');
        $ids = [$mine->id, $public->id, $hidden->id];

        $this->as($this->seller)->postJson('/api/v1/leads/bulk', ['ids' => $ids])->assertJsonValidationErrors('ids');
        $this->as($this->seller)->postJson('/api/v1/leads/bulk', ['ids' => $ids, 'status' => 'lost', 'tags' => ['roof', 'Call'], 'last_contacted_at' => '2026-12-20T15:00:00Z', 'is_public' => true])
            ->assertOk()->assertJsonPath('data', ['changed' => 1, 'kept' => 1]);
        $this->assertSame(['lost', ['Roof', 'Call'], true], [$mine->refresh()->status, $mine->tags, $mine->is_public]);
        $this->assertSame('2026-12-20 15:00:00', $mine->last_contacted_at->toDateTimeString());
        $this->assertSame('new', $public->refresh()->status);

        $this->as($this->admin)->postJson('/api/v1/leads/bulk', ['ids' => $ids, 'assignee_ids' => [$this->seller->id], 'junk' => true])->assertJsonPath('data.changed', 3);
        $this->assertNotNull($hidden->refresh()->junk_at);
        $this->assertNotNull($hidden->assigned_at);
        $this->assertSame(2, CrmNotification::query()->where('user_id', $this->seller->id)->where('kind', 'lead.assigned')->count());
        $this->assertDatabaseHas('record_activities', ['record_type' => 'lead', 'record_id' => $hidden->id, 'summary' => 'Marked the lead as junk']);

        $this->as($this->seller)->postJson('/api/v1/leads/bulk', ['ids' => $ids, 'delete' => true, 'confirmation' => 'DELETE'])->assertForbidden();
        $this->as($this->admin)->postJson('/api/v1/leads/bulk', ['ids' => $ids, 'delete' => true])->assertJsonValidationErrors('confirmation');
        $this->as($this->admin)->postJson('/api/v1/leads/bulk', ['ids' => $ids, 'delete' => true, 'confirmation' => 'DELETE'])->assertJsonPath('data.changed', 3);
        $this->assertSoftDeleted($hidden);
    }

    public function test_a_note_can_say_the_lead_was_contacted_and_its_writer_can_correct_it(): void
    {
        $lead = $this->lead('Old Barn', ['last_contacted_at' => '2026-12-10 10:00:00']);
        $lead->assignees()->attach([$this->seller->id]);
        $url = "/api/v1/leads/{$lead->id}/notes";
        $this->as($this->seller)->postJson($url, ['body' => 'Asked about price', 'contacted_at' => now()->addDay()->toISOString()])->assertJsonValidationErrors('contacted_at');
        $note = $this->as($this->seller)->postJson($url, ['body' => 'Asked about price', 'contacted_at' => '2026-12-22T15:30:00Z'])->assertCreated()->assertJsonPath('data.can_edit', true)->json('data.id');
        $this->assertSame('2026-12-22 15:30:00', $lead->refresh()->last_contacted_at->toDateTimeString());
        // An older contact written down later doesn't move the date back.
        $this->as($this->seller)->postJson($url, ['body' => 'First call', 'contacted_at' => '2026-12-11T15:30:00Z'])->assertCreated();
        $this->assertSame('2026-12-22 15:30:00', $lead->refresh()->last_contacted_at->toDateTimeString());

        $other = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::LEADS_VIEW_ALL]]);
        $this->as($other)->patchJson("/api/v1/lead-notes/{$note}", ['body' => 'Changed'])->assertForbidden();
        $this->as($this->seller)->patchJson("/api/v1/lead-notes/{$note}", ['body' => 'Asked about the price of a roof'])->assertOk()->assertJsonPath('data.body', 'Asked about the price of a roof');
        $this->as($this->admin)->deleteJson("/api/v1/lead-notes/{$note}")->assertNoContent();

        $this->as($this->seller)->postJson("/api/v1/leads/{$lead->id}/activity", ['summary' => 'Drove by the property'])->assertCreated();
        $this->assertDatabaseHas('record_activities', ['record_id' => $lead->id, 'action' => 'note', 'summary' => 'Drove by the property', 'user_id' => $this->seller->id]);
        $lead->update(['is_public' => true]);
        $outsider = User::factory()->create(['role' => UserRole::Staff, 'permissions' => []]);
        $this->as($outsider)->postJson("/api/v1/leads/{$lead->id}/activity", ['summary' => 'Hello'])->assertForbidden();
        // A logged call counts as contact too.
        $this->as($this->seller)->postJson('/api/v1/call-logs', ['subject_type' => 'lead', 'subject_id' => $lead->id, 'direction' => 'outbound', 'outcome' => 'answered'])->assertCreated();
        $this->assertTrue($lead->refresh()->last_contacted_at->gt(now()->subMinute()));
    }

    public function test_a_lead_can_be_junk_and_come_back(): void
    {
        $lead = $this->lead('Old Barn');
        $this->as($this->admin)->patchJson("/api/v1/leads/{$lead->id}", ['junk' => true, 'language' => 'Spanish'])->assertOk()->assertJsonPath('data.junk', true)->assertJsonPath('data.language', 'Spanish');
        $this->as($this->admin)->patchJson("/api/v1/leads/{$lead->id}", ['junk' => false])->assertJsonPath('data.junk', false);
        $lines = RecordActivity::query()->where('record_id', $lead->id)->where('action', 'junk')->pluck('summary')->all();
        $this->assertSame(['Marked the lead as junk', 'Took the lead out of junk'], $lines);
        foreach ($lines as $line) {
            $this->assertNotSame($line, Phrases::history($line, 'es'));
        }
    }

    public function test_files_on_a_lead_follow_its_own_access(): void
    {
        Storage::fake('local');
        $lead = $this->lead('Old Barn', ['is_public' => true]);
        $url = "/api/v1/records/lead/{$lead->id}/files";
        $upload = fn (): array => ['file' => UploadedFile::fake()->createWithContent('plan.txt', 'drawing')];
        $this->as($this->seller)->postJson($url, $upload())->assertForbidden();
        $this->as($this->seller)->getJson($url)->assertOk()->assertJsonPath('data', []);
        $lead->assignees()->attach($this->seller);
        $this->as($this->seller)->postJson($url, $upload() + ['customer_visible' => '1'])->assertJsonValidationErrors('customer_visible');
        $file = $this->as($this->seller)->postJson($url, $upload())->assertCreated()->json('data.id');
        $this->as($this->seller)->get("{$url}/{$file}")->assertOk();
        $this->as($this->seller)->getJson("/api/v1/leads/{$lead->id}")->assertJsonPath('meta.counts.files', 1);
        $this->as($this->seller)->getJson("/api/v1/appointments?lead={$lead->id}")->assertOk()->assertJsonPath('data', []);
        $lead->update(['is_public' => false]);
        $outsider = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::SALES_VIEW]]);
        $this->as($outsider)->getJson($url)->assertNotFound();
        $this->as($this->seller)->deleteJson("{$url}/{$file}", ['confirmation' => 'DELETE'])->assertNoContent();
    }

    public function test_converting_takes_files_tasks_notes_and_fields_to_the_customer(): void
    {
        $lead = $this->lead('Rosa Diaz', ['email' => 'rosa@example.test', 'company' => 'Diaz LLC']);
        $this->as($this->seller);
        $lead->notes()->make(['body' => 'Wants a new roof'])->forceFill(['author_id' => $this->seller->id, 'created_at' => '2026-11-02 12:00:00'])->save();
        $task = (new Task)->forceFill(['name' => 'Call Rosa', 'status' => 'not_started', 'lead_id' => $lead->id, 'created_by' => $this->admin->id]);
        $task->save();
        $file = (new CustomerFile(['name' => 'plan.pdf', 'blob_id' => 'b-1', 'size' => 5, 'uploaded_by' => $this->admin->id, 'customer_visible' => false, 'customer_upload' => false]))->forceFill(['lead_id' => $lead->id]);
        $file->save();
        $field = fn (string $type, string $name, string $kind = 'text'): CustomField => CustomField::query()->create(['record_type' => $type, 'name' => $name, 'type' => $kind, 'position' => 1]);
        [$apn, $hoa, $rooms] = [$field('lead', 'APN'), $field('lead', 'HOA'), $field('lead', 'Rooms')];
        [$customerApn, $contactHoa, $number] = [$field('customer', 'APN'), $field('contact', 'HOA'), $field('customer', 'Rooms', 'number')];
        foreach ([[$apn, '30-1234'], [$hoa, 'Yes'], [$rooms, 'three']] as [$one, $value]) {
            CustomFieldValue::query()->create(['custom_field_id' => $one->id, 'record_id' => $lead->id, 'value' => $value]);
        }

        $this->as($this->admin)->getJson("/api/v1/leads/{$lead->id}/conversion")->assertOk()->assertJsonPath('data.notes', 1)
            ->assertJsonPath('data.fields.0', ['id' => $apn->id, 'name' => 'APN', 'value' => '30-1234'])->assertJsonCount(3, 'data.targets');
        $body = ['name' => 'Diaz LLC', 'copy_notes' => true, 'fields' => [$apn->id => $customerApn->id, $hoa->id => $contactHoa->id, $rooms->id => $number->id],
            'contact' => ['name' => 'Rosa Diaz', 'email' => 'rosa@example.test', 'portal_enabled' => false]];
        $this->as($this->admin)->postJson("/api/v1/leads/{$lead->id}/conversion", ['fields' => [$apn->id => $hoa->id]] + $body)->assertJsonValidationErrors("fields.{$apn->id}");
        $customer = $this->as($this->admin)->postJson("/api/v1/leads/{$lead->id}/conversion", $body)->assertCreated()->json('data.id');

        $this->assertSame([$customer, $customer], [$task->refresh()->customer_account_id, $file->refresh()->customer_account_id]);
        $note = RecordNote::query()->where('subject_type', 'customer')->where('subject_id', $customer)->sole();
        $this->assertSame(['Wants a new roof', $this->seller->id, '2026-11-02'], [$note->body, $note->user_id, $note->created_at->toDateString()]);
        $value = fn (CustomField $one): ?string => CustomFieldValue::query()->where('custom_field_id', $one->id)->first()?->value;
        // "three" isn't a number, so it stays on the lead.
        $this->assertSame(['30-1234', 'Yes', null], [$value($customerApn), $value($contactHoa), $value($number)]);
        $this->assertSame(CustomerAccount::query()->findOrFail($customer)->contacts()->sole()->id, CustomFieldValue::query()->where('custom_field_id', $contactHoa->id)->sole()->record_id);
        $this->as($this->admin)->getJson("/api/v1/leads/{$lead->id}")->assertJsonPath('data.customer.id', $customer)->assertJsonPath('data.status', 'won');
    }
}
