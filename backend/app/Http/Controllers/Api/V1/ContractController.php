<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Models\Agreement;
use App\Models\AgreementRenewal;
use App\Models\ContractType;
use App\Models\CustomerFile;
use App\Models\CustomField;
use App\Models\CustomFieldValue;
use App\Models\Project;
use App\Models\RecordTag;
use App\Models\Task;
use App\Models\User;
use App\Support\AgreementMerge;
use App\Support\BusinessDay;
use App\Support\ContractList;
use App\Support\ContractTeam;
use App\Support\CsvFile;
use App\Support\CustomerMail;
use App\Support\LineItems;
use App\Support\Permissions;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * The rest of the legacy contract page: the summary with its two charts, types, the CSV file, copies, "mark
 * as signed", renewals, private details, tasks, and the fields used in the text. Reading needs sales.view and
 * every change sales.manage, like the contracts themselves (AgreementController). Copy, mark as signed and
 * the fields work for proposals too.
 */
class ContractController extends Controller
{
    /** Most rows in one CSV file. */
    private const EXPORT_LIMIT = 5000;

    /** The counters and the two charts above the list. */
    public function summary(): JsonResponse
    {
        Gate::authorize(Permissions::SALES_VIEW);
        $count = function (string $state): int {
            $query = Agreement::query()->where('kind', 'contract');
            ContractList::state($query, $state);

            return $query->count();
        };
        // Drafts, sent and signed contracts; withdrawn and declined ones would inflate the value. Every type is listed, also with none.
        $totals = Agreement::query()->where('kind', 'contract')->whereNotIn('status', ['void', 'declined'])
            ->groupBy('contract_type_id')->selectRaw('contract_type_id, count(*) as total, sum(value_cents) as value')->toBase()->get()->keyBy(fn ($row): int => (int) $row->contract_type_id);
        $types = ContractType::query()->orderBy('name')->get(['id', 'name'])->map(fn (ContractType $type): array => ['id' => $type->id, 'name' => $type->name]);
        if ($totals->has(0)) {
            $types->push(['id' => null, 'name' => null]);
        }

        return response()->json(['data' => [
            'counts' => collect(['active', 'expired', 'expiring', 'recent', 'waiting', 'signed'])->mapWithKeys(fn (string $state): array => [$state => $count($state)])
                ->put('trash', Agreement::onlyTrashed()->where('kind', 'contract')->count()),
            'types' => $types->map(fn (array $type): array => $type + ['count' => (int) ($totals[(int) $type['id']]->total ?? 0), 'value_cents' => (int) ($totals[(int) $type['id']]->value ?? 0)])
                ->sortByDesc(fn (array $type): array => [$type['count'], $type['value_cents']])->values(),
        ]]);
    }

    /** The list as a CSV file for Excel or Google Sheets, with the filters that are on. */
    public function export(Request $request): Response
    {
        Gate::authorize(Permissions::SALES_VIEW);
        $input = $request->validate(ContractList::rules() + ['q' => ['nullable', 'string', 'max:100'], 'tag' => ['nullable', 'string', 'max:40']]);
        $query = Agreement::query()->where('kind', 'contract')->with(['customerAccount:id,name', 'lead:id,name', 'contractType:id,name', 'project:id,name', 'assignees:users.id,name']);
        AgreementController::search($query, $input['q'] ?? null);
        RecordTag::filter($query, $request->user(), $input['tag'] ?? null, 'contract');
        ContractList::apply($query, $input);
        ContractList::sort($query, $input);
        $lines = [['#', 'Subject', 'Customer', 'Contract type', 'Contract value', 'Start date', 'End date', 'Project', 'Status', 'Signed by', 'Signed on', 'Assigned to']];
        foreach ($query->limit(self::EXPORT_LIMIT)->get() as $row) {
            $lines[] = [$row->number(), $row->title, $row->customerAccount?->name ?? $row->lead?->name, $row->contractType?->name,
                number_format($row->value_cents / 100, 2, '.', ''), $row->starts_on?->toDateString(), $row->ends_on?->toDateString(), $row->project?->name,
                $row->status === 'sent' ? 'awaiting signature' : $row->status, $row->signer_name, $row->accepted_at?->setTimezone('America/New_York')->toDateString(), $row->assignees->pluck('name')->implode(', ')];
        }

        return CsvFile::download('contracts', $lines);
    }

    /** The private side of a contract, which can change whatever its status: nothing here is in the text the customer reads. */
    public function details(Request $request, int $agreement): JsonResponse
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $input = $request->validate([
            'contract_type_id' => ['sometimes', 'nullable', 'integer', 'exists:contract_types,id'],
            'project_id' => ['sometimes', 'nullable', 'integer'],
            'description' => ['sometimes', 'nullable', 'string', 'max:10000'],
            'hidden_from_customer' => ['sometimes', 'boolean'],
            ...ContractTeam::rules($agreement),
            'assigned_to' => ['sometimes', 'nullable', 'integer'],
            'allow_comments' => ['sometimes', 'boolean'],
        ]);
        AgreementController::checkAssignee($input['assigned_to'] ?? null);
        $record = Agreement::query()->findOrFail($agreement);
        if (array_key_exists('project_id', $input)) {
            self::checkProject($input['project_id'], $record->customer_account_id);
        }
        DB::transaction(function () use ($request, $record, $input): void {
            $record->forceFill(Arr::except($input, ContractTeam::FIELDS))->save();
            ContractTeam::save($request->user(), $record, $input);
        });

        return $this->respond($record);
    }

    /** A project on a contract is one of the contract's customer. */
    public static function checkProject(?int $project, ?int $customer): void
    {
        if ($project !== null && ! Project::query()->whereKey($project)->where('customer_account_id', $customer)->exists()) {
            throw ValidationException::withMessages(['project_id' => 'Choose a project of this customer.']);
        }
    }

    /** A new draft with the same text, details, custom fields and files. Its term starts today and runs as long as the first one's. */
    public function copy(Request $request, int $agreement): JsonResponse
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $from = Agreement::query()->findOrFail($agreement);
        $today = BusinessDay::today();
        $days = $from->starts_on && $from->ends_on ? (int) $from->starts_on->diffInDays($from->ends_on) : null;
        $copied = [];
        try {
            $copy = DB::transaction(function () use ($request, $from, $today, $days, &$copied): Agreement {
                $copy = new Agreement;
                $copy->forceFill([
                    'kind' => $from->kind, 'customer_account_id' => $from->customer_account_id, 'lead_id' => $from->lead_id,
                    'title' => Str::limit($from->title, 173, '').' (copy)', 'content' => $from->sourceContent(), 'content_format' => $from->content_format,
                    'value_cents' => $from->value_cents, 'contract_type_id' => $from->contract_type_id, 'project_id' => $from->project_id, 'description' => $from->description,
                    'starts_on' => $from->starts_on ? $today : null, 'ends_on' => $days === null ? null : $today->addDays($days),
                    'created_by' => $request->user()->id, 'status' => 'draft', 'revision' => 1, 'restricted' => $from->restricted,
                    // A proposal is dated today and stays open as long as the first one did.
                    ...($from->kind === 'proposal' ? $from->only([...LineItems::COLUMNS, 'assigned_to', 'allow_comments', 'to_name', 'to_email', 'to_phone', 'to_address']) + [
                        'proposal_date' => $today,
                        'valid_until' => $from->valid_until && $from->proposal_date ? $today->addDays(max(0, (int) $from->proposal_date->diffInDays($from->valid_until))) : null,
                    ] : []),
                ])->save();
                $copy->assignees()->sync($from->assignees()->whereNull('users.disabled_at')->pluck('users.id'));
                foreach ($from->milestones()->orderBy('id')->get() as $step) {
                    // The steps come along, not when they were due or done.
                    $copy->milestones()->create(['name' => $step->name, 'amount_cents' => $step->amount_cents, 'notes' => $step->notes, 'created_by' => $request->user()->id]);
                }
                $fields = CustomField::query()->where('record_type', $from->kind)->pluck('id');
                foreach (CustomFieldValue::query()->whereIn('custom_field_id', $fields)->where('record_id', $from->id)->get() as $value) {
                    CustomFieldValue::create(['custom_field_id' => $value->custom_field_id, 'record_id' => $copy->id, 'value' => $value->value, 'updated_by' => $request->user()->id]);
                }
                RecordTag::replace($from->kind, $copy->id, RecordTag::of($from->kind, $from->id));
                foreach (CustomerFile::query()->where('agreement_id', $from->id)->get() as $file) {
                    $new = $file->replicate(['deleted_by']);
                    $new->forceFill(['blob_id' => (string) Str::uuid(), 'agreement_id' => $copy->id, 'uploaded_by' => $request->user()->id, 'customer_visible' => false, 'signed_with' => false]);
                    if ($file->link_url === null) {
                        if (! Storage::disk('local')->exists($file->storagePath())) {
                            continue;
                        }
                        abort_unless(Storage::disk('local')->copy($file->storagePath(), $new->storagePath()), 503, 'The files could not be copied.');
                        $copied[] = $new->storagePath();
                    }
                    $new->save();
                }

                return $copy;
            });
        } catch (\Throwable $error) {
            Storage::disk('local')->delete($copied);

            throw $error;
        }

        return response()->json(['data' => ['id' => $copy->id, 'kind' => $copy->kind]], 201);
    }

    /** Signed on paper or elsewhere: accepted without a drawn signature. "signed" false takes it back. */
    public function markSigned(Request $request, int $agreement): JsonResponse
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $input = $request->validate(['revision' => ['required', 'integer', 'min:1'], 'signed' => ['required', 'boolean']]);
        $record = DB::transaction(function () use ($request, $agreement, $input): Agreement {
            $record = AgreementController::lockRevision($agreement, (int) $input['revision']);
            if ($request->boolean('signed')) {
                self::signByHand($record, $request->user());
            } else {
                self::unsign($record);
            }
            $record->forceFill(['revision' => $record->revision + 1])->save();

            return $record;
        }, 3);

        return $this->respond($record);
    }

    /** The caller saves. */
    public static function signByHand(Agreement $record, User $by): void
    {
        abort_unless($record->isEditable(), 409, 'Only a draft or a sent one can be marked as signed.');
        if ($record->status === 'draft') {
            $record->source_content = $record->content;
            $record->content = AgreementMerge::fill($record);
        }
        $record->forceFill(['status' => 'accepted', 'accepted_at' => now(), 'marked_signed_at' => now(), 'marked_signed_by' => $by->id, 'stage' => null]);
        $record->exhibits()->update(['signed_with' => true]);
    }

    /** Back to where it was before staff marked it as signed. The caller saves. */
    public static function unsign(Agreement $record): void
    {
        abort_unless($record->status === 'accepted' && $record->marked_signed_at !== null, 409, 'This was signed by the customer. An administrator can clear the signature.');
        CustomerFile::query()->where('agreement_id', $record->id)->update(['signed_with' => false]);
        $sent = $record->sent_at !== null;
        $record->forceFill(['status' => $sent ? 'sent' : 'draft', 'accepted_at' => null, 'marked_signed_at' => null, 'marked_signed_by' => null]);
        if (! $sent) {
            $record->forceFill(['content' => $record->sourceContent(), 'source_content' => null]);
        }
    }

    public function renewals(int $agreement): JsonResponse
    {
        Gate::authorize(Permissions::SALES_VIEW);
        $record = Agreement::query()->findOrFail($agreement);

        return response()->json(['data' => $record->renewals()->with('renewer:id,name')->latest('id')->get()->map(fn (AgreementRenewal $renewal): array => $renewal->present())]);
    }

    /**
     * New dates and value, kept in the history. Without the signature the contract goes back to the customer to be
     * signed again (or to draft, when they never had it); a comment keeps who had signed.
     */
    public function renew(Request $request, int $agreement): JsonResponse
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $input = $request->validate([
            'revision' => ['required', 'integer', 'min:1'],
            'starts_on' => ['required', 'date_format:Y-m-d'],
            'ends_on' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:starts_on'],
            'value_cents' => ['required', 'integer', 'between:0,100000000000'],
            'keep_signature' => ['sometimes', 'boolean'],
        ]);
        $record = DB::transaction(function () use ($request, $agreement, $input): Agreement {
            $record = AgreementController::lockRevision($agreement, (int) $input['revision']);
            abort_unless($record->kind === 'contract', 404);
            abort_if($record->status === 'void', 409, 'A withdrawn contract can\'t be renewed. Copy it instead.');
            $signed = $record->status === 'accepted';
            $keep = $signed && $request->boolean('keep_signature');
            (new AgreementRenewal)->forceFill([
                'agreement_id' => $record->id, 'renewed_by' => $request->user()->id, 'signature_kept' => $keep,
                'old_starts_on' => $record->starts_on, 'old_ends_on' => $record->ends_on, 'old_value_cents' => $record->value_cents,
                'new_starts_on' => $input['starts_on'], 'new_ends_on' => $input['ends_on'] ?? null, 'new_value_cents' => $input['value_cents'],
            ])->save();
            $record->forceFill([
                'starts_on' => $input['starts_on'], 'ends_on' => $input['ends_on'] ?? null, 'value_cents' => (int) $input['value_cents'],
                'expiry_alerted_at' => null, 'revision' => $record->revision + 1,
            ]);
            if (! $keep) {
                if ($signed) {
                    AgreementController::noteClearedSignature($record, $request->user(), 'Signature cleared when the contract was renewed');
                }
                AgreementController::clearAnswer($record, $record->sent_at !== null ? 'sent' : 'draft');
            }
            $record->save();

            return $record;
        }, 3);

        return $this->respond($record);
    }

    /** Takes back the latest renewal: the dates and the value return to what they were. A cleared signature stays cleared. */
    public function undoRenewal(Request $request, int $agreement, int $renewal): JsonResponse
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $request->validate(['confirmation' => ['required', 'string', Rule::in(['DELETE'])]]);
        $record = DB::transaction(function () use ($agreement, $renewal): Agreement {
            $record = Agreement::query()->lockForUpdate()->findOrFail($agreement);
            $latest = $record->renewals()->latest('id')->firstOrFail();
            abort_unless($latest->id === $renewal, 409, 'Only the latest renewal can be removed.');
            $record->forceFill(['starts_on' => $latest->old_starts_on, 'ends_on' => $latest->old_ends_on, 'value_cents' => $latest->old_value_cents, 'expiry_alerted_at' => null, 'revision' => $record->revision + 1]);
            if ($record->status === 'sent') {
                AgreementController::refill($record);
            }
            $record->save();
            $latest->delete();

            return $record;
        }, 3);

        return $this->respond($record);
    }

    /** Every field used in the text, what it will say, and where to change it, so nothing is sent with a gap. */
    public function fields(int $agreement): JsonResponse
    {
        Gate::authorize(Permissions::SALES_VIEW);
        $record = Agreement::query()->with(['customerAccount', 'lead'])->findOrFail($agreement);

        $current = (string) $record->content;
        $used = AgreementMerge::used($record);
        $unknown = $record->isEditable() ? AgreementMerge::unknown($record) : [];
        if ($record->isEditable()) {
            AgreementController::refill($record);
        }

        return response()->json(['data' => $used, 'meta' => [
            'preview' => $record->content,
            'unknown' => $unknown,
            // The customer's details changed after it was sent; they still read the earlier ones until it is saved again.
            'outdated' => $record->status === 'sent' && $record->content !== $current,
        ]]);
    }

    /** What the fields say with the form as it stands, saved or not, so the text shows real names and amounts while it is written. */
    public function live(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $input = $request->validate([
            'id' => ['nullable', 'integer', 'min:1'],
            'kind' => ['required', Rule::in(Agreement::KINDS)],
            'customer_account_id' => ['nullable', 'integer', 'min:1'],
            'lead_id' => ['nullable', 'integer', 'min:1'],
            'title' => ['nullable', 'string', 'max:180'],
            'description' => ['nullable', 'string', 'max:10000'],
            'value_cents' => ['nullable', 'integer', 'between:0,100000000000'],
            'contract_type_id' => ['nullable', 'integer', 'min:1'],
            'project_id' => ['nullable', 'integer', 'min:1'],
            'starts_on' => ['nullable', 'date_format:Y-m-d'],
            'ends_on' => ['nullable', 'date_format:Y-m-d'],
            'valid_until' => ['nullable', 'date_format:Y-m-d'],
            'custom_fields' => ['sometimes', 'array', 'max:200'],
            'proposal_date' => ['nullable', 'date_format:Y-m-d'],
            'assigned_to' => ['nullable', 'integer', 'min:1'],
            'to_name' => ['nullable', 'string', 'max:160'],
            // Half typed is fine here: this only shows what the text would say.
            'to_email' => ['nullable', 'string', 'max:254'],
            'to_phone' => ['nullable', 'string', 'max:40'],
            'to_address' => ['nullable', 'string', 'max:500'],
            'item_count' => ['nullable', 'integer', 'between:0,100'],
            'subtotal_cents' => ['nullable', 'integer', 'between:0,1000000000000'],
        ]);
        $record = ! empty($input['id']) ? Agreement::query()->where('kind', $input['kind'])->findOrFail($input['id']) : new Agreement;
        // Only in memory: nothing is saved here.
        $record->forceFill(['value_cents' => (int) ($input['value_cents'] ?? 0)] + array_diff_key($input, array_flip(['id', 'custom_fields', 'value_cents', 'item_count', 'subtotal_cents'])));
        if (isset($input['item_count'])) {
            // Only how many there are, and what they come to: the table itself is made when it is saved.
            $record->forceFill(['items' => array_fill(0, (int) $input['item_count'], ['description' => '', 'quantity' => 1, 'unit_cents' => 0]) ?: null, 'subtotal_cents' => (int) ($input['subtotal_cents'] ?? 0)]);
        }

        return response()->json(['data' => (object) AgreementMerge::live($record, $input['custom_fields'] ?? [])]);
    }

    /** What the form's lists offer: the types, and the projects of the chosen customer. */
    public function options(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $input = $request->validate(['customer' => ['nullable', 'integer', 'min:1'], 'lead' => ['nullable', 'integer', 'min:1'], 'kind' => ['nullable', Rule::in(Agreement::KINDS)]]);
        $customer = $input['customer'] ?? null;
        $usual = $customer ? CustomerMail::recipients((int) $customer, Agreement::RIGHTS[$input['kind'] ?? 'contract'])->pluck('id')->all() : [];

        return response()->json(['data' => [
            'types' => ContractType::query()->orderBy('name')->get(['id', 'name']),
            // Who can be put on a contract: people whose permissions let them open one.
            'staff' => ContractTeam::staff(),
            'projects' => $customer ? Project::query()->where('customer_account_id', $customer)->latest('id')->limit(200)->get(['id', 'name']) : [],
            // Who the email can go to. "usual" are the ones who get it when nobody is chosen.
            'contacts' => $customer ? User::query()->where('role', UserRole::Customer)->where('customer_account_id', $customer)->whereNotNull('email')->orderBy('id')->limit(100)->get(['id', 'name', 'email'])
                ->map(fn (User $person): array => ['id' => $person->id, 'name' => $person->name, 'email' => $person->email, 'usual' => in_array($person->id, $usual, true)]) : [],
            ...(($input['kind'] ?? null) === 'proposal' ? [
                'team' => User::query()->where('role', '!=', UserRole::Customer)->whereNull('disabled_at')->orderBy('name')->get(['id', 'name']),
                'recipient' => $customer || isset($input['lead']) ? AgreementMerge::recipient((new Agreement)->forceFill(['customer_account_id' => $customer, 'lead_id' => $customer ? null : $input['lead'] ?? null])) : null,
            ] : []),
        ]]);
    }

    /** Tasks about this contract that this person may see. */
    public function tasks(Request $request, int $agreement): JsonResponse
    {
        Gate::authorize(Permissions::SALES_VIEW);
        $record = Agreement::query()->findOrFail($agreement);

        return self::tasksOf($request->user(), 'agreement_id', $record->id);
    }

    /** The tasks about one contract, estimate or invoice, open ones first. */
    public static function tasksOf(User $viewer, string $column, int $id): JsonResponse
    {
        $tasks = Task::query()->visibleToStaff($viewer)->where($column, $id)->with('assignees:id,name')->orderByRaw("status = 'completed'")->orderByRaw('due_on is null')->orderBy('due_on')->latest('id')->limit(200)->get();

        return response()->json(['data' => $tasks->map(fn (Task $task): array => [
            'id' => $task->id, 'name' => $task->name, 'status' => $task->status, 'due_on' => $task->due_on?->toDateString(),
            'assignees' => $task->assignees->map(fn ($person): array => ['id' => $person->id, 'name' => $person->name])->values(),
        ])]);
    }

    public function types(): JsonResponse
    {
        Gate::authorize(Permissions::SALES_VIEW);

        return response()->json(['data' => ContractType::query()->withCount('agreements')->orderBy('name')->get(['id', 'name'])]);
    }

    public function storeType(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $type = ContractType::create(['name' => trim($request->validate(['name' => ['required', 'string', 'max:100', 'unique:contract_types,name']], $this->typeMessages())['name'])]);

        return response()->json(['data' => ['id' => $type->id, 'name' => $type->name, 'agreements_count' => 0]], 201);
    }

    public function updateType(Request $request, int $type): JsonResponse
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $record = ContractType::query()->withCount('agreements')->findOrFail($type);
        $record->update(['name' => trim($request->validate(['name' => ['required', 'string', 'max:100', Rule::unique('contract_types', 'name')->ignore($record->id)]], $this->typeMessages())['name'])]);

        return response()->json(['data' => ['id' => $record->id, 'name' => $record->name, 'agreements_count' => $record->agreements_count]]);
    }

    /** Removes the label only: its contracts stay, without a type. */
    public function destroyType(Request $request, int $type): Response
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $request->validate(['confirmation' => ['required', 'string', Rule::in(['DELETE'])]]);
        ContractType::query()->findOrFail($type)->delete();

        return response()->noContent();
    }

    private function typeMessages(): array
    {
        return ['name.unique' => 'There is already a type with this name.'];
    }

    private function respond(Agreement $record): JsonResponse
    {
        return response()->json(['data' => ['id' => $record->id, 'status' => $record->status, 'revision' => $record->revision]]);
    }
}
