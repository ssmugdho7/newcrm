<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Models\CrmNotification;
use App\Models\Lead;
use App\Models\LeadForm;
use App\Models\User;
use App\Support\Assignees;
use App\Support\Leads\FacebookLeads;
use App\Support\Permissions;
use App\Support\Telegram\TelegramAlerts;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

/** Web-to-lead forms. Administrators build them; anyone with a form's link can submit it. */
class LeadFormController extends Controller
{
    public function index(): JsonResponse
    {
        Gate::authorize('manage-crm');

        return response()->json([
            'data' => LeadForm::query()->with('assignees:id,name')->orderBy('name')->get()->map(fn (LeadForm $form) => $this->summary($form)),
            'meta' => [
                'fields' => collect(LeadForm::FIELDS)->map(fn (array $field, string $name) => ['name' => $name, 'label' => $field[0]])->values(),
                // Where to point the Facebook app's leadgen webhook, and whether the server has its keys.
                'facebook' => ['configured' => FacebookLeads::enabled(), 'webhook_url' => url('/api/v1/public/webhooks/facebook-leads')],
            ],
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize('manage-crm');
        $input = $this->validated($request);
        $form = DB::transaction(function () use ($input, $request): LeadForm {
            $form = new LeadForm(Arr::except($input, ['assignee_ids', 'assigned_to']));
            $form->created_by = $request->user()->id;
            $form->save();
            $form->assignTo(Assignees::from($input) ?? []);

            return $form;
        });

        return response()->json(['data' => $this->summary($form->load('assignees:id,name'))], 201);
    }

    public function update(Request $request, int $form): JsonResponse
    {
        Gate::authorize('manage-crm');
        $record = LeadForm::query()->findOrFail($form);
        $input = $this->validated($request, $record);
        DB::transaction(function () use ($record, $input): void {
            $record->update(Arr::except($input, ['assignee_ids', 'assigned_to']));
            if (($people = Assignees::from($input)) !== null) {
                $record->assignTo($people);
            }
        });

        return response()->json(['data' => $this->summary($record->load('assignees:id,name'))]);
    }

    /** Deleting a form stops its link working. Leads it brought in stay. */
    public function destroy(Request $request, int $form): Response
    {
        Gate::authorize('manage-crm');
        $request->validate(['confirmation' => ['required', 'string', Rule::in(['DELETE'])]]);
        LeadForm::query()->findOrFail($form)->delete();

        return response()->noContent();
    }

    public function publicShow(string $key): JsonResponse
    {
        return response()->json(['data' => $this->activeForm($key)->publicShape()]);
    }

    public function publicSubmit(Request $request, string $key): JsonResponse
    {
        $form = $this->activeForm($key);
        $rules = ['name' => ['required', 'string', 'max:255'], 'company_website' => ['nullable', 'string', 'max:255']];
        foreach ($form->fields as $field) {
            if (isset(LeadForm::FIELDS[$field['name'] ?? ''])) {
                $rules[$field['name']] = [($field['required'] ?? false) ? 'required' : 'nullable', ...LeadForm::FIELDS[$field['name']][1]];
            }
        }
        $input = $request->validate($rules);
        $done = response()->json(['data' => ['message' => $form->success_message]], 201);
        // Honeypot: people never see this field, so a value means a bot. Answer as if it worked.
        if (filled($input['company_website'] ?? null)) {
            return $done;
        }
        unset($input['company_website']);

        $existing = ! $form->allow_duplicates && filled($input['email'] ?? null)
            ? Lead::query()->where('email', $input['email'])->latest('id')->first()
            : null;
        $assigned = $form->activeAssigneeIds();
        $lead = DB::transaction(function () use ($form, $input, $existing, $assigned): Lead {
            LeadForm::query()->whereKey($form->id)->increment('submissions');
            if ($existing) {
                $existing->notes()->create(['body' => Str::limit("Submitted the {$form->name} form again.\n".$this->noteFrom($input), 5000)]);
                $existing->touch();

                return $existing;
            }
            $lead = new Lead($input + ['status' => $form->status, 'source' => $form->source]);
            $lead->lead_form_id = $form->id;
            $lead->created_by = $form->created_by;
            $lead->save();
            $lead->assignees()->attach($assigned);
            $lead->forceFill(['assigned_at' => $assigned ? now() : null])->save();

            return $lead;
        });

        if (! $existing) {
            TelegramAlerts::lead($lead, "Web form: {$form->name}");
        }
        if ($form->notify) {
            CrmNotification::send($assigned ?: $this->leadManagers(), null, 'lead.web_form', ($existing ? 'Returning lead from ' : 'New lead from ').$form->name, $lead->name, "/admin/leads/{$lead->id}");
        }

        return $done;
    }

    private function activeForm(string $key): LeadForm
    {
        return LeadForm::query()->where('form_key', $key)->where('channel', 'web')->where('is_active', true)->firstOrFail();
    }

    /** @return list<int> */
    private function leadManagers(): array
    {
        return User::query()->whereNull('disabled_at')->where(fn ($query) => $query->where('role', UserRole::Admin)
            ->orWhere(fn ($staff) => $staff->where('role', UserRole::Staff)->whereJsonContains('permissions', Permissions::LEADS_VIEW_ALL)))
            ->pluck('id')->all();
    }

    private function noteFrom(array $input): string
    {
        return collect($input)->filter(fn ($value) => filled($value))
            ->map(fn ($value, $name) => ($name === 'name' ? 'Name' : LeadForm::FIELDS[$name][0]).': '.$value)->implode("\n");
    }

    private function validated(Request $request, ?LeadForm $form = null): array
    {
        $partial = $form !== null;
        $sometimes = $partial ? ['sometimes'] : [];
        $input = $request->validate([
            'name' => [...$sometimes, 'required', 'string', 'max:120'],
            'source' => [...$sometimes, 'required', 'string', Rule::exists('lead_sources', 'key')],
            'status' => [...$sometimes, 'required', 'string', Rule::exists('lead_statuses', 'key')],
            ...Assignees::rules($form?->assignees()->pluck('users.id')->all() ?? [], 'assigned_to'),
            'fields' => [...$sometimes, 'present', 'array', 'max:'.count(LeadForm::FIELDS)],
            'fields.*.name' => ['required', 'string', 'distinct', Rule::in(array_keys(LeadForm::FIELDS))],
            'fields.*.required' => ['sometimes', 'boolean'],
            'submit_label' => ['sometimes', 'required', 'string', 'max:60'],
            'success_message' => ['sometimes', 'required', 'string', 'max:500'],
            'notify' => ['sometimes', 'boolean'],
            'allow_duplicates' => ['sometimes', 'boolean'],
            'is_active' => ['sometimes', 'boolean'],
            'channel' => [$partial ? 'prohibited' : 'sometimes', Rule::in(LeadForm::CHANNELS)],
            'facebook_form_id' => ['sometimes', 'nullable', 'string', 'regex:/^\d{1,40}$/'],
        ]);
        if (isset($input['fields'])) {
            $input['fields'] = array_map(fn (array $field) => ['name' => $field['name'], 'required' => (bool) ($field['required'] ?? false)], array_values($input['fields']));
        }

        return $input;
    }

    private function summary(LeadForm $form): array
    {
        return [
            'id' => $form->id,
            'key' => $form->form_key,
            'name' => $form->name,
            'source' => $form->source,
            'status' => $form->status,
            ...$form->assigneeSummary(),
            'fields' => $form->fields,
            'submit_label' => $form->submit_label,
            'success_message' => $form->success_message,
            'notify' => $form->notify,
            'allow_duplicates' => $form->allow_duplicates,
            'is_active' => $form->is_active,
            'submissions' => (int) $form->submissions,
            'channel' => $form->channel ?? 'web',
            'facebook_form_id' => $form->facebook_form_id,
            'updated_at' => $form->updated_at?->toIso8601String(),
        ];
    }
}
