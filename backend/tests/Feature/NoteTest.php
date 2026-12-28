<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\Agreement;
use App\Models\CrmNotification;
use App\Models\CustomerAccount;
use App\Models\Lead;
use App\Models\LeadNote;
use App\Models\NoteLabel;
use App\Models\Project;
use App\Models\RecordNote;
use App\Models\User;
use App\Support\Permissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;
use ZipArchive;

class NoteTest extends TestCase
{
    use RefreshDatabase;

    private const API = '/api/v1/notes';

    private User $admin;

    private User $member;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $this->admin = User::factory()->create(['role' => UserRole::Admin, 'name' => 'Boss']);
        $this->member = User::factory()->create(['role' => UserRole::Staff, 'name' => 'Ana']);
    }

    private function as(User $user): self
    {
        $this->app['auth']->forgetGuards();

        return $this->withToken($user->createToken('t')->plainTextToken);
    }

    /** @return array<string, mixed> */
    private function make(array $fields = []): array
    {
        return $this->postJson(self::API, $fields + ['title' => 'Call back', 'body' => '<p>Ask about the <strong>roof</strong>.</p>', 'source' => 'personal_note'])->assertCreated()->json('data');
    }

    /** @return list<string> */
    private function titles(string $query = ''): array
    {
        return collect($this->getJson(self::API.$query)->assertOk()->json('data'))->pluck('title')->sort()->values()->all();
    }

    public function test_a_note_on_a_customer_is_in_the_list_and_on_the_customer(): void
    {
        $customer = CustomerAccount::factory()->create(['name' => 'Rivera Home']);
        $this->as($this->admin);
        $note = $this->make(['source' => 'customer', 'record_id' => $customer->id, 'priority' => 'urgent', 'color' => '#f96302', 'type' => 'follow_up',
            'body' => '<p onclick="x()">Ask about the <strong>roof</strong>.</p><script>alert(1)</script><ul><li>One</li></ul>']);
        $this->assertSame('<p>Ask about the <strong>roof</strong>.</p><ul><li>One</li></ul>', $note['html']);
        $this->assertSame(['Rivera Home', "/admin/customers/{$customer->id}", 'urgent', '#F96302', 'Follow up', 'Customer'], [$note['related']['name'], $note['related']['url'], $note['priority'], $note['color'], $note['type']['name'], $note['source']['name']]);

        $panel = "/api/v1/record-notes?subject_type=customer&subject_id={$customer->id}";
        $this->getJson($panel)->assertOk()->assertJsonPath('data.0.title', 'Call back')->assertJsonPath('data.0.formatted', true)->assertJsonPath('data.0.color', '#F96302');
        // Written on the customer's page: in the list as well, with its first sentence as the title.
        $this->postJson('/api/v1/record-notes', ['subject_type' => 'customer', 'subject_id' => $customer->id, 'body' => 'Has a dog. Ring twice.'])->assertCreated()->assertJsonPath('data.formatted', false);
        $this->getJson(self::API)->assertJsonPath('data.0.title', 'Has a dog.')->assertJsonPath('data.0.color', '#00A651')->assertJsonPath('data.0.priority', 'medium')->assertJsonPath('meta.total', 2);
        // Changed there, the plain text takes the place of the formatted one.
        $this->patchJson("/api/v1/record-notes/{$note['id']}", ['body' => 'Done'])->assertOk();
        $this->getJson(self::API."/{$note['id']}")->assertJsonPath('data.html', '<p>Done</p>');
        // Text without tags keeps its lines.
        $this->assertSame("One\nTwo", $this->make(['body' => "One\nTwo"])['body']);
        $this->postJson(self::API, ['title' => 'x', 'body' => '<p> </p>', 'source' => 'personal_note'])->assertJsonValidationErrors('body');
        $this->postJson(self::API, ['title' => 'x', 'body' => 'x', 'source' => 'customer'])->assertJsonValidationErrors('record_id');
    }

    public function test_everybody_only_sees_what_they_may(): void
    {
        $project = Project::factory()->create();
        $project->members()->attach($this->member->id);
        $customer = CustomerAccount::factory()->create();
        $this->as($this->admin);
        $hidden = $this->make(['source' => 'customer', 'record_id' => $customer->id, 'title' => 'Hidden customer']);
        $this->make(['source' => 'project', 'record_id' => $project->id, 'title' => 'On her project']);
        $this->make(['source' => 'project', 'record_id' => $project->id, 'title' => 'Private one', 'private' => true]);
        $this->make(['source' => 'staff', 'record_id' => $this->member->id, 'title' => 'About Ana']);
        $given = $this->make(['source' => 'customer', 'record_id' => $customer->id, 'title' => 'Given to Ana', 'assigned_to' => $this->member->id]);
        $this->assertSame("/admin/notes/{$given['id']}", CrmNotification::query()->where('user_id', $this->member->id)->where('kind', 'note.assigned')->sole()->url);

        $this->as($this->member);
        $this->assertSame(['Given to Ana', 'On her project'], $this->titles());
        $this->getJson(self::API."/{$given['id']}")->assertOk()->assertJsonPath('data.related.url', null)->assertJsonPath('data.can_edit', false);
        $this->patchJson(self::API."/{$given['id']}", ['title' => 'x'])->assertForbidden();
        $this->deleteJson(self::API."/{$given['id']}", ['confirmation' => 'DELETE'])->assertForbidden();
        $this->postJson(self::API."/{$given['id']}/share")->assertForbidden();
        $this->getJson(self::API."/{$hidden['id']}")->assertNotFound();
        $this->postJson(self::API, ['title' => 'x', 'body' => 'x', 'source' => 'customer', 'record_id' => $customer->id])->assertJsonValidationErrors('record_id');
        $this->getJson(self::API.'/records/customer')->assertOk()->assertJsonCount(0, 'data');
        $this->getJson(self::API.'/records/project')->assertOk()->assertJsonCount(1, 'data');
        $mine = $this->make(['title' => 'My own', 'private' => false]);
        $this->assertTrue($mine['private']);

        // A personal note is nobody else's, administrators included. Those of others that are not private they may correct.
        $this->as($this->admin);
        $this->assertNotContains('My own', $this->titles());
        $this->getJson(self::API."/{$mine['id']}")->assertNotFound();
        $this->getJson(self::API.'/export?format=csv&ids[]='.$mine['id'])->assertOk()->assertDontSee('My own');
        $this->as(User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $customer->id]))->getJson(self::API)->assertForbidden();
    }

    public function test_the_type_private_hides_a_note_from_everybody_else(): void
    {
        $this->as($this->member);
        $note = $this->make(['source' => 'crm_note', 'title' => 'Between us', 'type' => 'private']);
        $this->assertTrue($note['private']);

        $this->as($this->admin);
        $this->assertSame([], $this->titles());
        $this->getJson(self::API."/{$note['id']}")->assertNotFound();

        $this->as($this->member);
        $this->patchJson(self::API."/{$note['id']}", ['type' => 'general', 'private' => false])->assertOk()->assertJsonPath('data.private', false);
        $this->as($this->admin);
        $this->assertSame(['Between us'], $this->titles());
    }

    public function test_the_look_of_the_text_stays_and_nothing_harmful_does(): void
    {
        $this->as($this->admin);
        $kept = '<p style="text-align: center">Big <span style="color: #f96302; font-size: 18pt; background-color: #fff3a3">roof</span></p><table border="1" style="width: 100%"><tbody><tr><td>Area</td></tr></tbody></table>';
        $this->assertSame($kept, $this->getJson(self::API.'/'.$this->make(['body' => $kept])['id'])->assertOk()->json('data.html'));

        $html = $this->make(['body' => '<p style="position: fixed; background: url(https://x.test/a.png)" onclick="x()">Hi<script>alert(1)</script></p>'])['html'];
        $this->assertSame('<p>Hi</p>', $html);
    }

    public function test_filters_and_sorting(): void
    {
        $customer = CustomerAccount::factory()->create();
        $project = Project::factory()->create(['customer_account_id' => $customer->id]);
        $contract = (new Agreement)->forceFill(['kind' => 'contract', 'title' => 'New roof', 'status' => 'draft', 'customer_account_id' => $customer->id, 'content' => '<p>x</p>', 'created_by' => $this->admin->id]);
        $contract->save();
        $this->as($this->admin);
        $this->make(['source' => 'customer', 'record_id' => $customer->id, 'title' => 'A', 'priority' => 'low', 'color' => '#111111']);
        $this->make(['source' => 'project', 'record_id' => $project->id, 'title' => 'B', 'priority' => 'urgent', 'type' => 'important']);
        $this->make(['source' => 'contract', 'record_id' => $contract->id, 'title' => 'C', 'priority' => 'high', 'assigned_to' => $this->admin->id]);
        $old = $this->make(['title' => 'D']);
        RecordNote::query()->whereKey($old['id'])->toBase()->update(['created_at' => '2026-01-05 15:00:00', 'user_id' => $this->admin->id]);
        $on = fn (string $query): array => $this->titles("?{$query}");
        $this->assertSame([['A'], ['B'], ['C'], ['A', 'B', 'C'], ['D'], ['B'], ['A'], ['C'], [], ['D']], [$on('source=customer'), $on('priority=urgent'), $on('source=contract'), $on("customer={$customer->id}"), $on('from=2026-01-05&to=2026-01-05'),
            $on('type=important'), $on('color=%23111111'), $on("assigned={$this->admin->id}"), $on('source=proposal'), $on('source=personal_note')]);
        $order = fn (string $sort) => collect($this->getJson(self::API."?sort={$sort}")->json('data'))->pluck('title')->implode('');
        $this->assertSame(['DBCA', 'ABCD'], [substr('D'.str_replace('D', '', $order('priority&direction=desc')), 0, 4), $order('title&direction=asc')]);
        foreach (['number', 'source', 'note', 'color', 'type', 'date'] as $sort) {
            $this->getJson(self::API."?sort={$sort}&direction=asc")->assertOk()->assertJsonCount(4, 'data');
        }
        $this->assertStringContainsString('New roof', $this->getJson(self::API.'?source=contract')->json('data.0.related.name'));
    }

    public function test_the_notes_of_a_lead_are_the_same_notes(): void
    {
        $lead = Lead::factory()->create(['created_by' => $this->member->id]);
        $this->as($this->member);
        $id = $this->postJson("/api/v1/leads/{$lead->id}/notes", ['body' => 'Called, no answer', 'contacted_at' => now()->subHour()->toISOString()])->assertCreated()->json('data.id');
        $this->getJson(self::API)->assertJsonPath('data.0.id', $id)->assertJsonPath('data.0.source.key', 'lead')->assertJsonPath('data.0.related.url', "/admin/leads/{$lead->id}");
        $this->make(['source' => 'lead', 'record_id' => $lead->id, 'title' => 'From the list']);
        $this->getJson("/api/v1/leads/{$lead->id}/notes")->assertJsonCount(2, 'data');
        $this->as($this->admin);
        $this->make(['source' => 'lead', 'record_id' => $lead->id, 'private' => true]);
        $this->getJson("/api/v1/leads/{$lead->id}/notes")->assertJsonCount(3, 'data');
        $this->as($this->member);
        $this->getJson("/api/v1/leads/{$lead->id}/notes")->assertJsonCount(2, 'data');
        $this->getJson("/api/v1/leads/{$lead->id}")->assertJsonPath('meta.counts.notes', 2);
        $this->deleteJson("/api/v1/lead-notes/{$id}")->assertNoContent();
        $this->assertNotNull(LeadNote::withTrashed()->findOrFail($id)->deleted_at);
    }

    public function test_the_migration_copies_the_notes_of_leads_and_keeps_the_old_table(): void
    {
        $lead = Lead::factory()->create();
        $migration = require database_path('migrations/2027_02_28_090000_extend_record_notes.php');
        $migration->down();
        $old = DB::table('lead_notes')->insertGetId(['lead_id' => $lead->id, 'author_id' => $this->member->id, 'body' => 'Wants a metal roof', 'contacted_at' => '2026-07-02 10:00:00', 'created_at' => '2026-07-02 11:00:00', 'updated_at' => '2026-07-02 11:00:00']);
        DB::table('legacy_records')->insert(['source' => 'notes', 'source_id' => 9, 'target' => 'lead_notes', 'target_id' => $old]);
        $migration->up();
        $note = $lead->notes()->sole();
        $this->assertSame(['Wants a metal roof', $this->member->id, '2026-07-02 10:00:00', '2026-07-02 11:00:00'], [$note->body, $note->user_id, $note->contacted_at->toDateTimeString(), $note->created_at->toDateTimeString()]);
        $this->assertSame(['record_notes', $note->id], [DB::table('legacy_records')->value('target'), (int) DB::table('legacy_records')->value('target_id')]);
        $this->assertSame(1, DB::table('lead_notes')->count());
    }

    public function test_a_private_link_shows_only_the_note(): void
    {
        $this->as($this->admin);
        $note = $this->make(['source' => 'customer', 'record_id' => CustomerAccount::factory()->create(['name' => 'Rivera Home'])->id]);
        $this->assertNull($note['link']);
        $link = $this->postJson(self::API."/{$note['id']}/share")->assertOk()->json('data.link');
        $this->assertSame($link, $this->postJson(self::API."/{$note['id']}/share")->json('data.link'));
        $public = '/api/v1/public/notes/'.basename($link);
        $this->app['auth']->forgetGuards();
        $this->withoutToken()->getJson($public)->assertOk()->assertJsonPath('data.title', 'Call back')->assertDontSee('Rivera')->assertDontSee('Boss');
        $this->getJson('/api/v1/public/notes/'.str_repeat('a', 48))->assertNotFound();
        $this->as($this->admin)->deleteJson(self::API."/{$note['id']}/share")->assertOk()->assertJsonPath('data.link', null);
        $this->getJson($public)->assertNotFound();
        $again = $this->postJson(self::API."/{$note['id']}/share")->json('data.link');
        $this->assertNotSame($link, $again);
        $this->deleteJson(self::API."/{$note['id']}", ['confirmation' => 'DELETE'])->assertNoContent();
        $this->getJson('/api/v1/public/notes/'.basename($again))->assertNotFound();
    }

    public function test_files_on_a_note_follow_who_may_read_it(): void
    {
        Storage::fake('local');
        $this->as($this->member);
        $note = $this->make(['title' => 'Mine']);
        $files = "/api/v1/records/note/{$note['id']}/files";
        $file = $this->post($files, ['file' => UploadedFile::fake()->createWithContent('plan.txt', 'Plan')], ['Accept' => 'application/json'])->assertCreated()->json('data.id');
        $this->getJson(self::API)->assertJsonPath('data.0.files.0.name', 'plan.txt');
        $this->get("{$files}/{$file}")->assertOk();
        $this->post($files, ['file' => UploadedFile::fake()->createWithContent('b.txt', 'B'), 'customer_visible' => '1'], ['Accept' => 'application/json'])->assertUnprocessable();
        $this->as($this->admin);
        $this->getJson($files)->assertNotFound();
        $this->getJson("{$files}/{$file}")->assertNotFound();
        $this->getJson('/api/v1/files')->assertOk()->assertDontSee('plan.txt');
        $this->getJson("/api/v1/files/{$file}/download")->assertNotFound();
        $this->as($this->member)->deleteJson("{$files}/{$file}", ['confirmation' => 'DELETE'])->assertNoContent();
        $this->as($this->admin)->getJson('/api/v1/trash?type=customer-file')->assertJsonPath('data.0.title', 'File on a private note');
    }

    public function test_deleting_several_leaves_those_of_others(): void
    {
        $project = Project::factory()->create();
        $project->members()->attach($this->member->id);
        $this->as($this->admin);
        $theirs = $this->make(['source' => 'project', 'record_id' => $project->id])['id'];
        $this->as($this->member);
        $ids = [$this->make()['id'], $this->make()['id'], $theirs];
        $this->postJson(self::API.'/bulk', ['ids' => $ids])->assertUnprocessable();
        $this->postJson(self::API.'/bulk', ['ids' => $ids, 'confirmation' => 'DELETE'])->assertOk()->assertExactJson(['data' => ['changed' => 2, 'kept' => 1]]);
        $this->assertSame([$theirs], RecordNote::query()->pluck('id')->all());
    }

    public function test_import_and_export(): void
    {
        $customer = CustomerAccount::factory()->create(['name' => 'Peña & Co']);
        $csv = "title,rel_type,rel_id,note_type,description,priority,note_color,note_visibility,assigned_staff_id\n"
            ."Gate,customer,{$customer->id},follow_up,\"Code 1234, ring twice\",High,#0077cc,normal,{$this->member->id}\n"
            ."Empty,customer,{$customer->id},general,,low,,,\nGone,customer,99999,general,Text,low,,,\n,nowhere,,odd,Just text,odd,odd,,\n=1+1,personal_note,,general,x,medium,,personal,\n";
        $file = fn (): UploadedFile => UploadedFile::fake()->createWithContent('notes.csv', $csv);
        $this->as($this->admin);
        $this->post(self::API.'/import', ['file' => $file(), 'dry_run' => '1'], ['Accept' => 'application/json'])->assertOk()->assertJsonPath('data.ready', 3)->assertJsonPath('data.created', 0)
            ->assertJsonPath('data.skipped_count', 2)->assertJsonPath('data.skipped.0', ['row' => 3, 'name' => 'Empty', 'reason' => 'It has no text.']);
        $this->assertSame(0, RecordNote::query()->count());
        $this->post(self::API.'/import', ['file' => $file()], ['Accept' => 'application/json'])->assertOk()->assertJsonPath('data.created', 3);
        $gate = RecordNote::query()->where('title', 'Gate')->sole();
        $this->assertSame(['customer', $customer->id, 'follow_up', 'Code 1234, ring twice', 'high', '#0077CC', $this->member->id, false], [$gate->subject_type, $gate->subject_id, $gate->kind, $gate->body, $gate->priority, $gate->color, $gate->assigned_to, $gate->is_private]);
        $this->assertSame(['personal', 'general', 'medium', true], array_values(RecordNote::query()->whereNull('title')->sole()->only(['subject_type', 'kind', 'priority', 'is_private'])));

        $out = $this->get(self::API.'/export?format=csv')->assertOk()->getContent();
        $this->assertStringContainsString('Peña & Co', $out);
        $this->assertStringContainsString("'=1+1", $out);
        // Its own file can be imported again.
        $this->post(self::API.'/import', ['file' => UploadedFile::fake()->createWithContent('n.csv', $out), 'dry_run' => '1'], ['Accept' => 'application/json'])->assertOk()->assertJsonPath('data.ready', 3);

        $path = tempnam(sys_get_temp_dir(), 'x');
        file_put_contents($path, $this->get(self::API."/export?format=xlsx&ids[]={$gate->id}")->assertOk()->getContent());
        $zip = new ZipArchive;
        $this->assertTrue($zip->open($path) === true);
        $sheet = simplexml_load_string((string) $zip->getFromName('xl/worksheets/sheet1.xml'));
        $zip->close();
        unlink($path);
        $this->assertCount(2, $sheet->sheetData->row);
        $this->assertStringStartsWith('%PDF-1.4', $this->get(self::API.'/export?format=pdf')->assertOk()->getContent());
        $this->getJson(self::API.'/export?format=doc')->assertUnprocessable();
    }

    public function test_administrators_manage_sources_types_and_the_color(): void
    {
        $this->as($this->member);
        $this->putJson(self::API.'/color', ['color' => '#0077cc'])->assertForbidden();
        $this->postJson(self::API.'/labels/source', ['name' => 'Job site', 'color' => '#0077cc'])->assertForbidden();
        $this->getJson(self::API.'/setup')->assertOk()->assertJsonPath('data.default_color', '#00A651')->assertJsonCount(14, 'data.sources')->assertJsonCount(6, 'data.types');

        $this->as($this->admin);
        $this->putJson(self::API.'/color', ['color' => '#0077cc'])->assertOk()->assertJsonPath('data.default_color', '#0077CC');
        $this->assertSame('#0077CC', $this->make()['color']);
        $this->postJson(self::API.'/labels/source', ['name' => 'Job site', 'color' => '#0077cc'])->assertCreated()->assertJsonPath('data.sources.14.key', 'job_site')->assertJsonPath('data.sources.14.records', false);
        $this->postJson(self::API.'/labels/source', ['name' => 'Job site', 'color' => '#0077cc'])->assertJsonValidationErrors('key');
        $note = $this->make(['source' => 'job_site', 'title' => 'Site']);
        $this->assertSame(['Job site', null], [$note['source']['name'], $note['related']]);
        $label = NoteLabel::query()->where('key', 'job_site')->sole();
        $this->patchJson(self::API."/labels/source/{$label->id}", ['key' => 'yard', 'name' => 'Yard'])->assertOk();
        $this->assertSame(['Site'], $this->titles('?source=yard'));
        // Everybody on the team reads notes from the company's own sources.
        $this->as($this->member);
        $this->assertSame(['Site'], $this->titles());

        $this->as($this->admin);
        $customer = NoteLabel::query()->where('key', 'customer')->sole();
        $this->patchJson(self::API."/labels/source/{$customer->id}", ['key' => 'client', 'name' => 'Client'])->assertOk()->assertJsonPath('data.sources.0.key', 'customer')->assertJsonPath('data.sources.0.name', 'Client');
        $this->deleteJson(self::API."/labels/source/{$customer->id}")->assertOk()->assertJsonPath('data.sources.0.active', false);
        $this->postJson(self::API, ['title' => 'x', 'body' => 'x', 'source' => 'customer', 'record_id' => 1])->assertJsonValidationErrors('source');
        $this->deleteJson(self::API."/labels/source/{$label->id}")->assertOk()->assertJsonCount(14, 'data.sources');
        // The note stays, under the name its key stands for, and can still be changed.
        $this->patchJson(self::API."/{$note['id']}", ['title' => 'Still here', 'source' => 'personal_note'])->assertOk()->assertJsonPath('data.title', 'Still here');
    }

    public function test_the_sales_right_opens_notes_on_papers(): void
    {
        $contract = (new Agreement)->forceFill(['kind' => 'proposal', 'title' => 'Gutters', 'status' => 'draft', 'content' => '<p>x</p>', 'created_by' => $this->admin->id]);
        $contract->save();
        $this->as($this->admin);
        $this->make(['source' => 'proposal', 'record_id' => $contract->id, 'title' => 'On a proposal']);
        $this->as($this->member);
        $this->assertSame([], $this->titles());
        $this->as(User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::SALES_VIEW]]));
        $this->assertSame(['On a proposal'], $this->titles());
    }
}
