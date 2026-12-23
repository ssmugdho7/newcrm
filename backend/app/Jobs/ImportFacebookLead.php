<?php

namespace App\Jobs;

use App\Enums\UserRole;
use App\Models\CrmNotification;
use App\Models\Lead;
use App\Models\LeadForm;
use App\Models\User;
use App\Support\Integrations\Integrations;
use App\Support\Leads\FacebookLeads;
use App\Support\Permissions;
use App\Support\Telegram\TelegramAlerts;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;

/** Fetches one Facebook lead ads submission from the Graph API and files it as a lead. */
class ImportFacebookLead implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable;

    public int $tries = 5;

    /** @var list<int> */
    public array $backoff = [60, 300, 900, 3600];

    /** Facebook's standard question keys => lead columns. */
    private const COLUMNS = [
        'full_name' => 'name', 'email' => 'email', 'phone_number' => 'phone', 'company_name' => 'company', 'job_title' => 'title',
        'street_address' => 'address', 'city' => 'city', 'state' => 'state', 'province' => 'state', 'zip_code' => 'zip', 'post_code' => 'zip', 'country' => 'country',
    ];

    public function __construct(public readonly string $leadgenId, public readonly ?string $formId = null) {}

    public function handle(): void
    {
        $externalId = 'facebook:'.$this->leadgenId;
        if (! FacebookLeads::enabled() || Lead::withTrashed()->where('external_id', $externalId)->exists()) {
            return;
        }
        $response = Http::timeout(20)->acceptJson()->get(FacebookLeads::graphUrl($this->leadgenId), [
            'access_token' => Integrations::value('services.facebook_leads.page_access_token'),
            'fields' => 'field_data,created_time,form_id,ad_name,campaign_name,platform',
        ]);
        if ($response->clientError()) {
            // A bad token or a deleted lead won't fix itself by retrying.
            Log::warning('Facebook lead could not be fetched', ['leadgen_id' => $this->leadgenId, 'status' => $response->status(), 'error' => $response->json('error.message')]);

            return;
        }
        $response->throw();

        $data = (array) $response->json();
        $formId = (string) ($data['form_id'] ?? $this->formId ?? '');
        $route = LeadForm::query()->where('channel', 'facebook')->where('is_active', true)
            ->where(fn ($query) => $query->where('facebook_form_id', $formId)->orWhereNull('facebook_form_id'))
            ->orderByRaw('facebook_form_id is null')->orderBy('id')->first();
        if ($route === null) {
            Log::notice('Facebook lead skipped: no active Facebook lead ads route', ['leadgen_id' => $this->leadgenId, 'form_id' => $formId]);

            return;
        }

        [$values, $extra] = $this->values((array) ($data['field_data'] ?? []));
        $context = array_filter(['Ad' => $data['ad_name'] ?? null, 'Campaign' => $data['campaign_name'] ?? null, 'Platform' => $data['platform'] ?? null, 'Facebook form' => $formId ?: null]);
        $details = collect($extra + $context)->map(fn ($value, $label) => "{$label}: {$value}")->implode("\n");

        $existing = ! $route->allow_duplicates && filled($values['email'] ?? null)
            ? Lead::query()->where('email', $values['email'])->latest('id')->first() : null;
        $assigned = $route->activeAssigneeIds();
        try {
            $lead = DB::transaction(function () use ($route, $values, $details, $existing, $externalId, $assigned): Lead {
                LeadForm::query()->whereKey($route->id)->increment('submissions');
                if ($existing) {
                    $existing->notes()->create(['body' => Str::limit("Came in again from Facebook lead ads ({$route->name}).\n{$details}", 5000)]);
                    $existing->touch();

                    return $existing;
                }
                $lead = new Lead($values + ['status' => $route->status, 'source' => $route->source,
                    'description' => Str::limit(trim(($values['description'] ?? '')."\n".$details), 5000, '') ?: null]);
                $lead->lead_form_id = $route->id;
                $lead->created_by = $route->created_by;
                $lead->external_id = $externalId;
                $lead->save();
                $lead->assignees()->attach($assigned);
                $lead->forceFill(['assigned_at' => $assigned ? now() : null])->save();

                return $lead;
            });
        } catch (QueryException $error) {
            // Another worker filed the same lead a moment ago.
            if (Lead::withTrashed()->where('external_id', $externalId)->exists()) {
                return;
            }
            throw $error;
        }

        if (! $existing) {
            TelegramAlerts::lead($lead, 'Facebook lead ad');
        }
        if ($route->notify) {
            $recipients = $assigned ?: User::query()->whereNull('disabled_at')
                ->where(fn ($query) => $query->where('role', UserRole::Admin)
                    ->orWhere(fn ($staff) => $staff->where('role', UserRole::Staff)->whereJsonContains('permissions', Permissions::LEADS_VIEW_ALL)))
                ->pluck('id')->all();
            CrmNotification::send($recipients, null, 'lead.facebook', ($existing ? 'Returning lead from ' : 'New lead from ').'Facebook', $lead->name, "/admin/leads/{$lead->id}");
        }
    }

    /**
     * @param  array<int, mixed>  $fields
     * @return array{0: array<string, string>, 1: array<string, string>} lead columns, and other answers by question
     */
    private function values(array $fields): array
    {
        $values = [];
        $extra = [];
        $limits = ['name' => 255, 'email' => 255, 'phone' => 50, 'company' => 200, 'title' => 100, 'address' => 1000, 'city' => 100, 'state' => 100, 'zip' => 20, 'country' => 100];
        foreach (array_slice($fields, 0, 60) as $field) {
            $key = Str::lower((string) ($field['name'] ?? ''));
            $answer = trim(implode(', ', array_map('strval', array_filter((array) ($field['values'] ?? []), 'is_scalar'))));
            if ($key === '' || $answer === '') {
                continue;
            }
            $column = self::COLUMNS[$key] ?? null;
            if ($column === 'email' && filter_var($answer, FILTER_VALIDATE_EMAIL) === false) {
                $column = null;
            }
            if ($column !== null && ! isset($values[$column])) {
                $values[$column] = Str::limit($answer, $limits[$column], '');
            } elseif (in_array($key, ['first_name', 'last_name'], true)) {
                $values[$key] = $answer;
            } else {
                $extra[Str::limit(Str::headline((string) preg_replace('/[^a-z0-9_ ]+/', '', $key)), 80, '')] = Str::limit($answer, 1000, '');
            }
        }
        if (! isset($values['name'])) {
            $values['name'] = trim(($values['first_name'] ?? '').' '.($values['last_name'] ?? '')) ?: ($values['email'] ?? 'Facebook lead');
        }
        unset($values['first_name'], $values['last_name']);

        return [$values, $extra];
    }
}
