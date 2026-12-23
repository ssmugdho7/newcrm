<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Http\Resources\AgreementResource;
use App\Models\Agreement;
use App\Models\AgreementComment;
use App\Models\CrmNotification;
use App\Models\CustomerFile;
use App\Models\CustomField;
use App\Models\CustomFieldValue;
use App\Models\RecordTag;
use App\Models\User;
use App\Notifications\AgreementMail;
use App\Support\AgreementMerge;
use App\Support\AgreementPdf;
use App\Support\BusinessDay;
use App\Support\ContractList;
use App\Support\ContractTeam;
use App\Support\CustomerMail;
use App\Support\CustomFieldRecord;
use App\Support\LineItems;
use App\Support\Permissions;
use App\Support\Phone\AutomaticTexts;
use App\Support\SignatureImage;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Contracts and proposals. Staff with sales.manage write them; a contact with the contracts or
 * proposals right reads them in the portal; anyone with the link reads a sent one and can accept it.
 */
class AgreementController extends Controller
{
    public function index(Request $request): AnonymousResourceCollection
    {
        Gate::authorize(Permissions::SALES_VIEW);
        $input = $request->validate([
            'kind' => ['nullable', Rule::in(Agreement::KINDS)],
            'status' => ['nullable', Rule::in(Agreement::STATUSES)],
            'q' => ['nullable', 'string', 'max:100'],
            'tag' => ['nullable', 'string', 'max:40'],
            'page' => ['sometimes', 'integer', 'min:1'],
            'per_page' => ['sometimes', 'integer', Rule::in([10, 20, 25, 50, 100, 500])],
            // The company's own fields as columns, not the sensitive ones.
            'with_fields' => ['sometimes', 'boolean'],
        ] + ContractList::rules());
        $query = self::summaryQuery();
        RecordTag::filter($query, $request->user(), $input['tag'] ?? null, 'contract');
        foreach (['kind', 'status'] as $filter) {
            if (isset($input[$filter])) {
                $query->where($filter, $input[$filter]);
            }
        }
        self::search($query, $input['q'] ?? null);
        ContractList::apply($query, $input);
        ContractList::sort($query, $input);

        return self::page($query, $input, $input['kind'] ?? null);
    }

    /** One page of a list, with the company's own fields (not the sensitive ones) when the screen asks for them. @param array<string, mixed> $input */
    public static function page(Builder $query, array $input, ?string $kind): AnonymousResourceCollection
    {
        $page = $query->paginate((int) ($input['per_page'] ?? 20))->withQueryString();
        if ($kind !== null) {
            $tags = RecordTag::namesFor($kind, $page->getCollection()->pluck('id')->all());
            $page->getCollection()->each(fn (Agreement $row) => $row->setAttribute('tag_names', $tags[$row->id] ?? []));
        }
        if (($input['with_fields'] ?? false) && $kind !== null) {
            $fields = CustomFieldRecord::fields($kind)->where('sensitive', false);
            $values = CustomFieldValue::query()->whereIn('custom_field_id', $fields->pluck('id'))->whereIn('record_id', $page->getCollection()->pluck('id'))->get()->groupBy('record_id');
            $page->getCollection()->each(fn (Agreement $row) => $row->setAttribute('field_values', (object) ($values->get($row->id)?->pluck('value', 'custom_field_id')->all() ?? [])));

            return AgreementResource::collection($page)->additional(['fields' => $fields->map(fn (CustomField $field): array => ['id' => $field->id, 'name' => $field->name, 'type' => $field->type])->values()]);
        }

        return AgreementResource::collection($page);
    }

    /** Title, number (as shown, or just its digits), customer, lead, type or project. */
    public static function search(Builder $query, ?string $words): void
    {
        $words = trim((string) $words);
        if ($words === '') {
            return;
        }
        $term = '%'.$words.'%';
        $query->where(function (Builder $inner) use ($words, $term): void {
            $inner->where('title', 'like', $term)->orWhere('number', $words)
                ->orWhereHas('customerAccount', fn (Builder $account) => $account->where('name', 'like', $term))
                ->orWhereHas('lead', fn (Builder $lead) => $lead->where('name', 'like', $term))
                ->orWhereHas('contractType', fn (Builder $type) => $type->where('name', 'like', $term))
                ->orWhereHas('project', fn (Builder $project) => $project->where('name', 'like', $term));
            if (preg_match('/^(?:(?:CON|PRO)-?|#)?0*(\d{1,15})$/i', $words, $match) === 1) {
                $inner->orWhere(fn (Builder $number) => $number->whereNull('number')->where('id', $match[1]));
            }
        });
    }

    public function show(int $agreement): AgreementResource
    {
        Gate::authorize(Permissions::SALES_VIEW);

        return new AgreementResource($this->detailQuery()->findOrFail($agreement));
    }

    /** What the customer will read, before it is sent: the text with its fields filled in, and the files that go with it. */
    public function preview(int $agreement): AgreementResource
    {
        Gate::authorize(Permissions::SALES_VIEW);
        $record = $this->detailQuery()->findOrFail($agreement);
        if ($record->status === 'draft') {
            // Only in memory: nothing is saved here.
            self::refill($record);
        }

        return new AgreementResource($record);
    }

    /** An attachment on the page behind the emailed link. */
    public function publicFile(string $kind, int $agreement, string $hash, int $file): StreamedResponse
    {
        return $this->exhibit($this->publicRecord($kind, $agreement, $hash), $file);
    }

    /** The same attachment for the signed-in customer. The right to see contracts is enough: it is part of one. */
    public function portalFile(Request $request, int $agreement, int $file): StreamedResponse
    {
        return $this->exhibit($this->customerScope(Agreement::query(), $request->user())->findOrFail($agreement), $file);
    }

    private function exhibit(Agreement $record, int $file): StreamedResponse
    {
        $item = $record->exhibits()->whereNull('link_url')->findOrFail($file);
        $disk = Storage::disk('local');
        abort_unless($disk->exists($item->storagePath()), 404);

        return $disk->download($item->storagePath(), $item->name, [
            'Content-Type' => 'application/octet-stream',
            'Cache-Control' => 'private, no-store',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    /** Staff download any contract or proposal as a PDF, drafts included (stamped DRAFT). */
    public function pdf(int $agreement): Response
    {
        Gate::authorize(Permissions::SALES_VIEW);

        return $this->pdfResponse($this->detailQuery()->findOrFail($agreement), true);
    }

    public function portalPdf(Request $request, int $agreement): Response
    {
        return $this->pdfResponse($this->customerScope($this->detailQuery(), $request->user())->findOrFail($agreement), false);
    }

    public function publicPdf(string $kind, int $agreement, string $hash): Response
    {
        return $this->pdfResponse($this->publicRecord($kind, $agreement, $hash), false);
    }

    private function pdfResponse(Agreement $record, bool $staff): Response
    {
        return response(AgreementPdf::render($record, $staff), 200, [
            'Content-Type' => 'application/pdf',
            'Content-Disposition' => 'attachment; filename="'.AgreementPdf::filename($record).'"',
            'Cache-Control' => 'private, no-store',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $input = $request->validate($this->rules() + ['kind' => ['required', Rule::in(Agreement::KINDS)]]);
        $agreement = DB::transaction(function () use ($request, $input): Agreement {
            $agreement = new Agreement;
            $agreement->forceFill($this->values($input, $input['kind']) + [
                'kind' => $input['kind'], 'created_by' => $request->user()->id, 'status' => 'draft', 'revision' => 1,
            ])->save();
            ContractTeam::save($request->user(), $agreement, $input);
            $this->saveCustomFields($request->user(), $agreement, $input);

            return $agreement;
        }, 3);

        return (new AgreementResource($this->detailQuery()->findOrFail($agreement->id)))->response()->setStatusCode(201);
    }

    public function update(Request $request, int $agreement): AgreementResource
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $input = $request->validate($this->rules($agreement) + ['revision' => ['required', 'integer', 'min:1']]);
        DB::transaction(function () use ($request, $agreement, $input): void {
            $record = self::lockRevision($agreement, (int) $input['revision']);
            abort_unless($record->isEditable(), 409, 'Only a draft or one that is waiting for a signature can be edited.');
            $this->saveCustomFields($request->user(), $record, $input);
            $record->forceFill($this->values($input, $record->kind, $record) + ['revision' => $record->revision + 1]);
            if ($record->status === 'sent') {
                // Like the legacy CRM, a sent one can be corrected until it is signed. The link shows the new text at once.
                if (trim($record->content) === '' && empty($record->items)) {
                    throw ValidationException::withMessages(['content' => 'Write the text first.']);
                }
                $record->source_content = $record->content;
                self::refill($record);
            }
            $record->save();
            ContractTeam::save($request->user(), $record, $input);
        }, 3);

        return new AgreementResource($this->detailQuery()->findOrFail($agreement));
    }

    /**
     * send: draft to sent (optionally emailed). void: withdraw a sent or accepted one. draft: take a sent or
     * declined one back to work on it. decline: the customer said no some other way.
     */
    public function transition(Request $request, int $agreement): AgreementResource
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $input = $request->validate([
            'revision' => ['required', 'integer', 'min:1'],
            'action' => ['required', Rule::in(['send', 'void', 'draft', 'decline'])],
            'notify' => ['sometimes', 'boolean'],
        ] + $this->mailRules());
        $record = DB::transaction(function () use ($agreement, $input): Agreement {
            $record = self::lockRevision($agreement, (int) $input['revision']);
            $send = $input['action'] === 'send';
            $from = ['send' => ['draft'], 'void' => ['sent', 'accepted'], 'draft' => ['sent', 'declined', 'void'], 'decline' => ['sent']][$input['action']];
            abort_unless(in_array($record->status, $from, true) && ! ($input['action'] === 'draft' && $record->signature !== null), 409, 'This agreement cannot make that change.');
            if ($input['action'] === 'draft') {
                self::clearAnswer($record, 'draft');
                $record->forceFill(['voided_at' => null, 'revision' => $record->revision + 1])->save();

                return $record;
            }
            if ($send) {
                self::prepareToSend($record);
            }
            [$status, $stamp] = ['send' => ['sent', 'sent_at'], 'void' => ['void', 'voided_at'], 'decline' => ['declined', 'declined_at']][$input['action']];
            $record->forceFill([
                'status' => $status,
                $stamp => now(),
                'stage' => null,
                'revision' => $record->revision + 1,
            ])->save();

            return $record;
        }, 3);
        if ($input['action'] === 'send' && ($input['notify'] ?? false)) {
            $this->email($record, $input);
        }

        return new AgreementResource($this->detailQuery()->findOrFail($agreement));
    }

    /** Checks a draft and fills its fields in, so the customer reads (and signs) the final text. The caller saves. */
    public static function prepareToSend(Agreement $record): void
    {
        abort_if($record->customer_account_id === null && $record->lead_id === null, 409, 'Choose a customer or lead first.');
        abort_if(trim((string) $record->content) === '' && empty($record->items), 409, 'Write the text before sending it.');
        abort_if($record->hidden_from_customer, 409, 'It is hidden from the customer. Turn that off before sending it.');
        $record->source_content = $record->content;
        self::refill($record);
    }

    public function send(Request $request, int $agreement): JsonResponse
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $input = $request->validate($this->mailRules());
        $record = Agreement::query()->findOrFail($agreement);
        abort_unless($record->status === 'sent', 409, 'Send the agreement before emailing it.');
        abort_if($record->hidden_from_customer, 409, 'It is hidden from the customer. Turn that off before sending it.');
        $sent = $this->email($record, $input);
        abort_if($sent === 0, 409, 'Nobody can receive it. Check the contacts\' portal rights, or the lead\'s email.');

        return response()->json(['data' => ['sent' => $sent]]);
    }

    /**
     * Administrators can clear the signature on an accepted contract so it can be changed and signed
     * again, as in the legacy CRM. It goes back to draft; a comment keeps who signed, when and from where.
     */
    public function clearSignature(Request $request, int $agreement): AgreementResource
    {
        Gate::authorize('manage-crm');
        $input = $request->validate(['revision' => ['required', 'integer', 'min:1']]);
        if ($request->input('confirmation') !== 'DELETE') {
            throw ValidationException::withMessages(['confirmation' => 'Type DELETE exactly to clear the signature.']);
        }
        DB::transaction(function () use ($request, $agreement, $input): void {
            $record = self::lockRevision($agreement, (int) $input['revision']);
            abort_unless($record->status === 'accepted', 409, 'Only an accepted agreement has a signature to clear.');
            self::noteClearedSignature($record, $request->user());
            self::clearAnswer($record, 'draft');
            $record->forceFill(['revision' => $record->revision + 1])->save();
        }, 3);

        return new AgreementResource($this->detailQuery()->findOrFail($agreement));
    }

    /** Keeps who had signed, when and from where, before the signature goes. */
    public static function noteClearedSignature(Agreement $record, User $by, string $what = 'Signature cleared'): void
    {
        $signed = $record->accepted_at?->setTimezone('America/New_York')->format('M j, Y g:i A');
        $note = new AgreementComment(['body' => $what.' by '.$by->name.'. It was signed by '.($record->signer_name ?: 'the customer')
            .($record->signer_email ? ' ('.$record->signer_email.')' : '').($signed ? ' on '.$signed.' Eastern' : '').($record->signer_ip ? ' from IP '.$record->signer_ip : '').'.']);
        $note->forceFill(['agreement_id' => $record->id, 'user_id' => $by->id, 'from_customer' => false])->save();
    }

    /** Takes the answer off, for a draft (its fields empty again) or to wait for a new signature. The caller saves. */
    public static function clearAnswer(Agreement $record, string $status): void
    {
        $record->forceFill([
            'status' => $status, 'accepted_at' => null, 'declined_at' => null, 'signer_name' => null, 'signer_email' => null, 'signer_ip' => null,
            'signature' => null, 'initials_image' => null, 'marked_signed_at' => null, 'marked_signed_by' => null, 'stage' => null,
        ]);
        CustomerFile::query()->where('agreement_id', $record->id)->update(['signed_with' => false]);
        if ($status === 'draft') {
            $record->forceFill(['sent_at' => null, 'content' => $record->sourceContent(), 'source_content' => null]);
        } else {
            self::refill($record);
        }
    }

    /** Fills the fields in again from the text as written, after something the customer reads has changed. The caller saves. */
    public static function refill(Agreement $record): void
    {
        $record->content = $record->sourceContent();
        $record->content = AgreementMerge::fill($record);
    }

    public function destroy(Request $request, int $agreement): Response
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $input = $request->validate(['revision' => ['required', 'integer', 'min:1']]);
        if ($request->input('confirmation') !== 'DELETE') {
            throw ValidationException::withMessages(['confirmation' => 'Type DELETE exactly to move this to Trash.']);
        }
        DB::transaction(function () use ($request, $agreement, $input): void {
            $record = self::lockRevision($agreement, (int) $input['revision']);
            abort_if($record->status === 'accepted', 409, 'An accepted agreement is a record. Void it instead.');
            $record->forceFill(['revision' => $record->revision + 1]);
            $record->moveToTrash($request->user());
        }, 3);

        return response()->noContent();
    }

    public function portalIndex(Request $request): AnonymousResourceCollection
    {
        return AgreementResource::collection($this->customerScope(self::summaryQuery(), $request->user())->latest('id')->paginate(20));
    }

    public function portalShow(Request $request, int $agreement): AgreementResource
    {
        return new AgreementResource($this->customerScope($this->detailQuery(), $request->user())->findOrFail($agreement));
    }

    public function portalAnswer(Request $request, int $agreement): AgreementResource
    {
        $user = $request->user();
        $record = $this->customerScope(Agreement::query(), $user)->findOrFail($agreement);

        return $this->answer($request, $record, $user->email);
    }

    /** The page behind emailed links, including links the legacy CRM sent. */
    public function publicShow(string $kind, int $agreement, string $hash): AgreementResource
    {
        return new AgreementResource($this->publicRecord($kind, $agreement, $hash));
    }

    public function publicAnswer(Request $request, string $kind, int $agreement, string $hash): AgreementResource
    {
        return $this->answer($request, $this->publicRecord($kind, $agreement, $hash), null);
    }

    private function publicRecord(string $kind, int $agreement, string $hash): Agreement
    {
        abort_unless(in_array($kind, Agreement::KINDS, true), 404);
        $record = $this->detailQuery()->where('kind', $kind)->forCustomers()->find($agreement);
        abort_unless($record !== null && hash_equals($record->public_hash, $hash), 404);

        return $record;
    }

    /** Accept (typed name + drawn signature) or decline. Only once, only while it is open. */
    private function answer(Request $request, Agreement $record, ?string $knownEmail): AgreementResource
    {
        $input = $request->validate([
            'decision' => ['required', Rule::in(['accept', 'decline'])],
            'name' => ['required_if:decision,accept', 'nullable', 'string', 'max:120'],
            'email' => ['nullable', 'email', 'max:254'],
            'signature' => ['required_if:decision,accept', 'nullable', 'string', 'max:300000'],
            // Drawn once and put in every initials box of the text.
            'initials' => ['nullable', 'string', 'max:12'],
            'initials_image' => ['nullable', 'string', 'max:300000'],
            'agree' => ['required_if:decision,accept', 'accepted_if:decision,accept'],
            // What the page showed (AgreementResource "version"), so a text changed meanwhile is read again before it is signed.
            'version' => ['nullable', 'string', 'max:32'],
        ]);
        $accept = $input['decision'] === 'accept';
        if ($accept) {
            SignatureImage::check((string) $input['signature']);
            if (filled($input['initials_image'] ?? null)) {
                SignatureImage::check((string) $input['initials_image'], 'initials_image');
            }
        }

        $updated = DB::transaction(function () use ($record, $input, $accept, $knownEmail, $request): Agreement {
            $locked = Agreement::query()->lockForUpdate()->findOrFail($record->id);
            abort_unless($locked->awaitsAnswer(), 409, $locked->isExpired() && $locked->status === 'sent' ? 'This proposal has expired. Ask us for a new one.' : 'This was already answered or withdrawn.');
            abort_if($accept && isset($input['version']) && ! hash_equals($locked->version(), $input['version']), 409, 'The text changed after you opened it. Read it again before you sign.');
            $locked->forceFill($accept ? [
                'content' => AgreementMerge::initials((string) $locked->content, trim((string) $input['name']), $input['initials'] ?? null, $locked->content_format === 'html' ? ($input['initials_image'] ?? null) : null),
                'initials_image' => $input['initials_image'] ?? null,
                'status' => 'accepted', 'accepted_at' => now(), 'signer_name' => trim((string) $input['name']),
                'signer_email' => $knownEmail ?? ($input['email'] ?? null), 'signer_ip' => $request->ip(), 'signature' => $input['signature'],
                'revision' => $locked->revision + 1,
            ] : ['status' => 'declined', 'declined_at' => now(), 'signer_email' => $knownEmail ?? ($input['email'] ?? null), 'signer_ip' => $request->ip(), 'revision' => $locked->revision + 1])->save();
            if ($accept) {
                $locked->exhibits()->update(['signed_with' => true]);
            }

            return $locked;
        }, 3);

        CrmNotification::send($updated->team(), null, 'agreement',
            ucfirst($updated->kind).' '.$updated->number().($accept ? ' was accepted' : ' was declined'),
            $accept ? 'Signed by '.$updated->signer_name.'.' : null, '/admin/agreements/'.$updated->id);

        return new AgreementResource($this->detailQuery()->findOrFail($updated->id));
    }

    /** Who gets the email and what it says. Without contacts, everyone on the account who may see it. @return array<string, mixed> */
    private function mailRules(): array
    {
        return [
            'contact_ids' => ['sometimes', 'array', 'list', 'max:50'],
            'contact_ids.*' => ['integer', 'distinct'],
            'cc' => ['sometimes', 'array', 'list', 'max:10'],
            'cc.*' => ['email', 'max:254', 'distinct'],
            'message' => ['nullable', 'string', 'max:5000'],
            'attach_pdf' => ['sometimes', 'boolean'],
        ];
    }

    /** @param array<string, mixed> $input */
    private function email(Agreement $record, array $input = []): int
    {
        $mail = fn (array $cc = []): AgreementMail => new AgreementMail($record, trim((string) ($input['message'] ?? '')) ?: null, $cc, (bool) ($input['attach_pdf'] ?? false));
        $cc = $input['cc'] ?? [];
        if ($record->customer_account_id !== null) {
            // The link works without signing in, so any contact with an address can be chosen by hand.
            $recipients = isset($input['contact_ids'])
                ? User::query()->where('role', UserRole::Customer)->where('customer_account_id', $record->customer_account_id)->whereNotNull('email')->whereKey($input['contact_ids'])->orderBy('id')->get()
                : CustomerMail::recipients($record->customer_account_id, Agreement::RIGHTS[$record->kind]);
            // Copies go with the first email only, so nobody gets the same one several times.
            foreach ($recipients as $index => $contact) {
                $contact->notify($mail($index === 0 ? $cc : []));
            }
            $count = $recipients->count();
            // Nobody on the account can receive it, but the proposal itself says where it goes.
            if ($count === 0 && ! isset($input['contact_ids']) && filled($record->to_email)) {
                Notification::route('mail', [$record->to_email => $record->to_name ?: $record->customerAccount->name])->notify($mail($cc)->locale(User::languageOfEmail($record->to_email)));
                $count = 1;
            }
        } else {
            $email = $record->to_email ?: $record->lead?->email;
            if (! is_string($email) || $email === '') {
                return 0;
            }
            Notification::route('mail', [$email => $record->to_name ?: $record->lead?->name])->notify($mail($cc)->locale(User::languageOfEmail($email)));
            $count = 1;
        }
        AutomaticTexts::agreement($record);
        if ($count > 0) {
            $record->forceFill(['last_emailed_at' => now()])->saveQuietly();
        }

        return $count;
    }

    private function customerScope(Builder $query, User $user): Builder
    {
        abort_unless($user->role === UserRole::Customer && $user->customer_account_id !== null, 403);
        $kinds = array_keys(array_filter(Agreement::RIGHTS, fn (string $right): bool => $user->hasPortalPermission($right)));
        abort_if($kinds === [], 403, 'Your portal access does not include contracts or proposals.');

        return $query->where('customer_account_id', $user->customer_account_id)->whereIn('kind', $kinds)->forCustomers();
    }

    public static function summaryQuery(): Builder
    {
        return Agreement::query()->select(['id', 'kind', 'number', 'status', 'title', 'value_cents', 'customer_account_id', 'lead_id', 'starts_on', 'ends_on', 'valid_until', 'sent_at', 'accepted_at', 'revision', 'created_at',
            'contract_type_id', 'project_id', 'hidden_from_customer', 'marked_signed_at', 'restricted', 'proposal_date', 'assigned_to', 'stage', 'to_name'])
            ->with(['customerAccount:id,name', 'lead:id,name', 'contractType:id,name', 'project:id,name', 'assignees:users.id,name']);
    }

    private function detailQuery(): Builder
    {
        return Agreement::query()->with(['customerAccount:id,name', 'lead:id,name,email', 'creator:id,name', 'contractType:id,name', 'project:id,name', 'markedSignedBy:id,name', 'assignees:users.id,name', 'exhibits', 'assignee:id,name', 'salesDocument:id,kind,number,proposal_id,issue_date']);
    }

    public static function lockRevision(int $id, int $revision): Agreement
    {
        $record = Agreement::query()->lockForUpdate()->findOrFail($id);
        abort_unless($record->revision === $revision, 409, 'This agreement has changed. Refresh before trying again.');

        return $record;
    }

    private function rules(?int $record = null): array
    {
        // Like the legacy form, a draft can be saved before its text is written.
        $content = AgreementMerge::rules();
        $content['content'][0] = 'nullable';

        return [
            'title' => ['required', 'string', 'max:180'],
            ...$content,
            'contract_type_id' => ['nullable', 'integer', 'exists:contract_types,id'],
            'project_id' => ['nullable', 'integer'],
            'description' => ['nullable', 'string', 'max:10000'],
            'hidden_from_customer' => ['sometimes', 'boolean'],
            'customer_account_id' => ['nullable', 'integer', 'exists:customer_accounts,id', 'required_without:lead_id'],
            'lead_id' => ['nullable', 'integer', 'exists:leads,id'],
            'value_cents' => ['nullable', 'integer', 'between:0,100000000000'],
            'starts_on' => ['nullable', 'date_format:Y-m-d'],
            'ends_on' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:starts_on'],
            'valid_until' => ['nullable', 'date_format:Y-m-d'],
            'custom_fields' => ['sometimes', 'array', 'max:200'],
            ...ContractTeam::rules($record),
            // Proposals only.
            'proposal_date' => ['nullable', 'date_format:Y-m-d'],
            'assigned_to' => ['nullable', 'integer'],
            'allow_comments' => ['sometimes', 'boolean'],
            'to_name' => ['nullable', 'string', 'max:160'],
            'to_email' => ['nullable', 'email', 'max:254'],
            'to_phone' => ['nullable', 'string', 'max:40'],
            'to_address' => ['nullable', 'string', 'max:500'],
            ...LineItems::rules(required: false),
        ];
    }

    /** The company's own fields are on the same form, so they save (or fail) together with the rest. @param array<string, mixed> $input */
    private function saveCustomFields(User $user, Agreement $record, array $input): void
    {
        if (! empty($input['custom_fields'])) {
            CustomFieldRecord::save($user, $record->kind, CustomFieldRecord::forStaff($user, $record->kind, $record->id), $input['custom_fields']);
        }
    }

    private function values(array $input, string $kind, ?Agreement $record = null): array
    {
        $contract = $kind === 'contract';
        // A contract belongs to a customer; a proposal may go to a customer or to a lead.
        if ($contract && empty($input['customer_account_id'])) {
            throw ValidationException::withMessages(['customer_account_id' => 'Choose the customer this contract is with.']);
        }

        ContractController::checkProject($input['project_id'] ?? null, $input['customer_account_id'] ?? null);
        $format = $input['content_format'] ?? 'text';
        $blank = trim((string) preg_replace('/<(?!img|iframe)[^>]*>|&nbsp;|\xc2\xa0/i', '', (string) ($input['content'] ?? ''))) === '';

        return [
            'title' => $input['title'],
            ...($blank ? ['content' => '', 'content_format' => $format] : AgreementMerge::content($input['content'], $format)),
            'contract_type_id' => $contract ? ($input['contract_type_id'] ?? null) : null,
            'project_id' => $input['project_id'] ?? null,
            'description' => $input['description'] ?? null,
            'hidden_from_customer' => (bool) ($input['hidden_from_customer'] ?? $record?->hidden_from_customer ?? false),
            'customer_account_id' => $input['customer_account_id'] ?? null,
            'lead_id' => ! empty($input['customer_account_id']) ? null : ($input['lead_id'] ?? null),
            'value_cents' => (int) ($input['value_cents'] ?? 0),
            'starts_on' => $contract ? ($input['starts_on'] ?? null) : null,
            'ends_on' => $contract ? ($input['ends_on'] ?? null) : null,
            'valid_until' => $contract ? null : ($input['valid_until'] ?? null),
            ...($contract ? [] : self::proposalValues($input, $record)),
        ];
    }

    /** What only a proposal has. A screen that doesn't send something leaves it as it is. @param array<string, mixed> $input */
    private static function proposalValues(array $input, ?Agreement $record): array
    {
        self::checkAssignee($input['assigned_to'] ?? null);
        if (array_key_exists('valid_until', $input) && isset($input['valid_until'], $input['proposal_date']) && $input['valid_until'] < $input['proposal_date']) {
            throw ValidationException::withMessages(['valid_until' => 'This date can\'t be before the proposal\'s own date.']);
        }
        $values = array_intersect_key($input, array_flip(['proposal_date', 'assigned_to', 'allow_comments', 'to_name', 'to_email', 'to_phone', 'to_address']));
        if ($record === null) {
            $values['proposal_date'] ??= BusinessDay::date();
        }
        if (! empty($input['items'])) {
            $lines = LineItems::values($input);

            return ['value_cents' => $lines['total_cents']] + array_diff_key($lines, ['total_cents' => true]) + $values;
        }
        if (array_key_exists('items', $input)) {
            // No items any more: the total is the one typed in the form.
            return ['items' => null, 'subtotal_cents' => 0, 'discount_cents' => 0, 'discount_percent_bp' => null, 'tax_basis_points' => 0, 'tax_cents' => 0, 'adjustment_cents' => 0] + $values;
        }

        return (empty($record?->items) ? [] : ['value_cents' => $record->value_cents]) + $values;
    }

    /** The person a proposal is assigned to works here. */
    public static function checkAssignee(?int $person): void
    {
        if ($person !== null && ! User::query()->whereKey($person)->where('role', '!=', UserRole::Customer)->exists()) {
            throw ValidationException::withMessages(['assigned_to' => 'Choose someone from the team.']);
        }
    }
}
