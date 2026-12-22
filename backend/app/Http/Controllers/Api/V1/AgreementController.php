<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Http\Resources\AgreementResource;
use App\Models\Agreement;
use App\Models\AgreementComment;
use App\Models\CrmNotification;
use App\Models\RecordTag;
use App\Models\User;
use App\Notifications\AgreementMail;
use App\Support\AgreementMerge;
use App\Support\AgreementPdf;
use App\Support\CustomerMail;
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
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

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
        ]);
        $query = $this->summaryQuery();
        RecordTag::filter($query, $request->user(), $input['tag'] ?? null, 'contract');
        foreach (['kind', 'status'] as $filter) {
            if (isset($input[$filter])) {
                $query->where($filter, $input[$filter]);
            }
        }
        if (filled($input['q'] ?? null)) {
            $term = '%'.$input['q'].'%';
            $query->where(fn (Builder $inner) => $inner->where('title', 'like', $term)->orWhere('number', trim($input['q']))
                ->orWhereHas('customerAccount', fn (Builder $account) => $account->where('name', 'like', $term))
                ->orWhereHas('lead', fn (Builder $lead) => $lead->where('name', 'like', $term)));
        }

        return AgreementResource::collection($query->latest('id')->paginate(20)->withQueryString());
    }

    public function show(int $agreement): AgreementResource
    {
        Gate::authorize(Permissions::SALES_VIEW);

        return new AgreementResource($this->detailQuery()->findOrFail($agreement));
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
        $agreement = new Agreement;
        $agreement->forceFill($this->values($input, $input['kind']) + [
            'kind' => $input['kind'], 'created_by' => $request->user()->id, 'status' => 'draft', 'revision' => 1,
        ])->save();

        return (new AgreementResource($this->detailQuery()->findOrFail($agreement->id)))->response()->setStatusCode(201);
    }

    public function update(Request $request, int $agreement): AgreementResource
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $input = $request->validate($this->rules() + ['revision' => ['required', 'integer', 'min:1']]);
        DB::transaction(function () use ($agreement, $input): void {
            $record = $this->lockRevision($agreement, (int) $input['revision']);
            abort_unless($record->status === 'draft', 409, 'Only a draft can be edited.');
            $record->forceFill($this->values($input, $record->kind) + ['revision' => $record->revision + 1])->save();
        }, 3);

        return new AgreementResource($this->detailQuery()->findOrFail($agreement));
    }

    /** send: draft to sent (optionally emailed). void: withdraw a sent or accepted one. */
    public function transition(Request $request, int $agreement): AgreementResource
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $input = $request->validate([
            'revision' => ['required', 'integer', 'min:1'],
            'action' => ['required', Rule::in(['send', 'void'])],
            'notify' => ['sometimes', 'boolean'],
        ]);
        $record = DB::transaction(function () use ($agreement, $input): Agreement {
            $record = $this->lockRevision($agreement, (int) $input['revision']);
            $send = $input['action'] === 'send';
            abort_unless($send ? $record->status === 'draft' : in_array($record->status, ['sent', 'accepted'], true), 409, 'This agreement cannot make that change.');
            abort_if($send && $record->customer_account_id === null && $record->lead_id === null, 409, 'Choose a customer or lead first.');
            if ($send) {
                // Merge fields such as {client_company} are filled in now, so the customer reads (and signs) the final text.
                $record->content = AgreementMerge::fill($record);
            }
            $record->forceFill([
                'status' => $send ? 'sent' : 'void',
                $send ? 'sent_at' : 'voided_at' => now(),
                'revision' => $record->revision + 1,
            ])->save();

            return $record;
        }, 3);
        if ($input['action'] === 'send' && ($input['notify'] ?? false)) {
            $this->email($record);
        }

        return new AgreementResource($this->detailQuery()->findOrFail($agreement));
    }

    public function send(int $agreement): JsonResponse
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $record = Agreement::query()->findOrFail($agreement);
        abort_unless($record->status === 'sent', 409, 'Send the agreement before emailing it.');
        $sent = $this->email($record);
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
            $record = $this->lockRevision($agreement, (int) $input['revision']);
            abort_unless($record->status === 'accepted', 409, 'Only an accepted agreement has a signature to clear.');
            $signed = $record->accepted_at?->setTimezone('America/New_York')->format('M j, Y g:i A');
            $note = new AgreementComment(['body' => 'Signature cleared by '.$request->user()->name.'. It was signed by '.($record->signer_name ?: 'the customer')
                .($record->signer_email ? ' ('.$record->signer_email.')' : '').($signed ? ' on '.$signed.' Eastern' : '').($record->signer_ip ? ' from IP '.$record->signer_ip : '').'.']);
            $note->forceFill(['agreement_id' => $record->id, 'user_id' => $request->user()->id, 'from_customer' => false])->save();
            $record->forceFill([
                'status' => 'draft', 'accepted_at' => null, 'sent_at' => null, 'signer_name' => null, 'signer_email' => null,
                'signer_ip' => null, 'signature' => null, 'revision' => $record->revision + 1,
            ])->save();
        }, 3);

        return new AgreementResource($this->detailQuery()->findOrFail($agreement));
    }

    public function destroy(Request $request, int $agreement): Response
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $input = $request->validate(['revision' => ['required', 'integer', 'min:1']]);
        if ($request->input('confirmation') !== 'DELETE') {
            throw ValidationException::withMessages(['confirmation' => 'Type DELETE exactly to move this to Trash.']);
        }
        DB::transaction(function () use ($request, $agreement, $input): void {
            $record = $this->lockRevision($agreement, (int) $input['revision']);
            abort_if($record->status === 'accepted', 409, 'An accepted agreement is a record. Void it instead.');
            $record->forceFill(['revision' => $record->revision + 1]);
            $record->moveToTrash($request->user());
        }, 3);

        return response()->noContent();
    }

    public function portalIndex(Request $request): AnonymousResourceCollection
    {
        return AgreementResource::collection($this->customerScope($this->summaryQuery(), $request->user())->latest('id')->paginate(20));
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
        $record = $this->detailQuery()->where('kind', $kind)->where('status', '!=', 'draft')->find($agreement);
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
            'agree' => ['required_if:decision,accept', 'accepted_if:decision,accept'],
        ]);
        $accept = $input['decision'] === 'accept';
        if ($accept) {
            SignatureImage::check((string) $input['signature']);
        }

        $updated = DB::transaction(function () use ($record, $input, $accept, $knownEmail, $request): Agreement {
            $locked = Agreement::query()->lockForUpdate()->findOrFail($record->id);
            abort_unless($locked->awaitsAnswer(), 409, $locked->isExpired() && $locked->status === 'sent' ? 'This proposal has expired. Ask us for a new one.' : 'This was already answered or withdrawn.');
            $locked->forceFill($accept ? [
                'content' => AgreementMerge::initials((string) $locked->content, trim((string) $input['name'])),
                'status' => 'accepted', 'accepted_at' => now(), 'signer_name' => trim((string) $input['name']),
                'signer_email' => $knownEmail ?? ($input['email'] ?? null), 'signer_ip' => $request->ip(), 'signature' => $input['signature'],
                'revision' => $locked->revision + 1,
            ] : ['status' => 'declined', 'declined_at' => now(), 'signer_email' => $knownEmail ?? ($input['email'] ?? null), 'signer_ip' => $request->ip(), 'revision' => $locked->revision + 1])->save();

            return $locked;
        }, 3);

        CrmNotification::send([$updated->created_by], null, 'agreement',
            ucfirst($updated->kind).' '.$updated->number().($accept ? ' was accepted' : ' was declined'),
            $accept ? 'Signed by '.$updated->signer_name.'.' : null, '/admin/agreements/'.$updated->id);

        return new AgreementResource($this->detailQuery()->findOrFail($updated->id));
    }

    private function email(Agreement $record): int
    {
        if ($record->customer_account_id !== null) {
            $recipients = CustomerMail::recipients($record->customer_account_id, Agreement::RIGHTS[$record->kind]);
            Notification::send($recipients, new AgreementMail($record));
            $count = $recipients->count();
        } else {
            $email = $record->lead?->email;
            if (! is_string($email) || $email === '') {
                return 0;
            }
            Notification::route('mail', [$email => $record->lead->name])->notify((new AgreementMail($record))->locale(User::languageOfEmail($email)));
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

        return $query->where('customer_account_id', $user->customer_account_id)->whereIn('kind', $kinds)->where('status', '!=', 'draft');
    }

    private function summaryQuery(): Builder
    {
        return Agreement::query()->select(['id', 'kind', 'number', 'status', 'title', 'value_cents', 'customer_account_id', 'lead_id', 'starts_on', 'ends_on', 'valid_until', 'sent_at', 'accepted_at', 'revision', 'created_at'])
            ->with(['customerAccount:id,name', 'lead:id,name']);
    }

    private function detailQuery(): Builder
    {
        return Agreement::query()->with(['customerAccount:id,name', 'lead:id,name,email', 'creator:id,name']);
    }

    private function lockRevision(int $id, int $revision): Agreement
    {
        $record = Agreement::query()->lockForUpdate()->findOrFail($id);
        abort_unless($record->revision === $revision, 409, 'This agreement has changed. Refresh before trying again.');

        return $record;
    }

    private function rules(): array
    {
        return [
            'title' => ['required', 'string', 'max:180'],
            ...AgreementMerge::rules(),
            'customer_account_id' => ['nullable', 'integer', 'exists:customer_accounts,id', 'required_without:lead_id'],
            'lead_id' => ['nullable', 'integer', 'exists:leads,id'],
            'value_cents' => ['nullable', 'integer', 'between:0,100000000000'],
            'starts_on' => ['nullable', 'date_format:Y-m-d'],
            'ends_on' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:starts_on'],
            'valid_until' => ['nullable', 'date_format:Y-m-d'],
        ];
    }

    private function values(array $input, string $kind): array
    {
        $contract = $kind === 'contract';
        // A contract belongs to a customer; a proposal may go to a customer or to a lead.
        if ($contract && empty($input['customer_account_id'])) {
            throw ValidationException::withMessages(['customer_account_id' => 'Choose the customer this contract is with.']);
        }

        return [
            'title' => $input['title'],
            ...AgreementMerge::content($input['content'], $input['content_format'] ?? 'text'),
            'customer_account_id' => $input['customer_account_id'] ?? null,
            'lead_id' => ! empty($input['customer_account_id']) ? null : ($input['lead_id'] ?? null),
            'value_cents' => (int) ($input['value_cents'] ?? 0),
            'starts_on' => $contract ? ($input['starts_on'] ?? null) : null,
            'ends_on' => $contract ? ($input['ends_on'] ?? null) : null,
            'valid_until' => $contract ? null : ($input['valid_until'] ?? null),
        ];
    }
}
