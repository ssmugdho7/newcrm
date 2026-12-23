<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Models\Agreement;
use App\Models\AgreementComment;
use App\Models\CrmNotification;
use App\Models\User;
use App\Notifications\AgreementCommentMail;
use App\Support\CustomerMail;
use App\Support\Permissions;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

/**
 * Comments on contracts and proposals (legacy contract and proposal comments). Staff who can see
 * sales read them and those who manage sales write; the customer reads and writes from the portal
 * or the emailed link. Drafts have no customer side. Staff comments email the customer; customer
 * comments notify the staff member who wrote the document.
 */
class AgreementCommentController extends Controller
{
    private const CLOSED = 'Comments are off for this one. Call or email us instead.';

    public function index(int $agreement): JsonResponse
    {
        Gate::authorize(Permissions::SALES_VIEW);

        return $this->list(Agreement::query()->findOrFail($agreement), request()->user());
    }

    public function store(Request $request, int $agreement): JsonResponse
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $record = Agreement::query()->findOrFail($agreement);
        $comment = $this->add($record, $this->body($request), $request->user(), null, false);
        if ($record->status !== 'draft') {
            $this->emailCustomer($record, $comment);
        }

        return response()->json(['data' => $comment->present($request->user())], 201);
    }

    public function destroy(Request $request, int $comment): Response
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $request->validate(['confirmation' => ['required', 'string', Rule::in(['DELETE'])]]);
        $record = AgreementComment::query()->findOrFail($comment);
        abort_unless($record->user_id === $request->user()->id || $request->user()->role === UserRole::Admin, 403);
        $record->delete();

        return response()->noContent();
    }

    public function portalIndex(Request $request, int $agreement): JsonResponse
    {
        return $this->list($this->portalRecord($request->user(), $agreement), null);
    }

    public function portalStore(Request $request, int $agreement): JsonResponse
    {
        $record = $this->portalRecord($request->user(), $agreement);
        abort_unless($record->allow_comments, 409, self::CLOSED);
        $comment = $this->add($record, $this->body($request), $request->user(), null, true);
        $this->notifyStaff($record, $comment);

        return response()->json(['data' => $comment->present()], 201);
    }

    public function publicIndex(string $kind, int $agreement, string $hash): JsonResponse
    {
        return $this->list($this->publicRecord($kind, $agreement, $hash), null);
    }

    public function publicStore(Request $request, string $kind, int $agreement, string $hash): JsonResponse
    {
        $record = $this->publicRecord($kind, $agreement, $hash);
        abort_unless($record->allow_comments, 409, self::CLOSED);
        $name = $request->validate(['name' => ['nullable', 'string', 'max:120']])['name'] ?? null;
        $fallback = $record->customer_account_id ? null : $record->lead?->name;
        $comment = $this->add($record, $this->body($request), null, filled($name) ? trim($name) : ($fallback ?? 'Customer'), true);
        $this->notifyStaff($record, $comment);

        return response()->json(['data' => $comment->present()], 201);
    }

    private function list(Agreement $record, ?User $viewer): JsonResponse
    {
        $comments = $record->comments()->with('user:id,name,role')->orderBy('created_at')->orderBy('id')->limit(500)->get();

        return response()->json(['data' => $comments->map(fn (AgreementComment $comment): array => $comment->present($viewer))->values()]);
    }

    private function body(Request $request): string
    {
        return trim($request->validate(['body' => ['required', 'string', 'max:5000']])['body']);
    }

    private function add(Agreement $record, string $body, ?User $user, ?string $name, bool $fromCustomer): AgreementComment
    {
        $comment = new AgreementComment(['body' => $body]);
        $comment->forceFill(['agreement_id' => $record->id, 'user_id' => $user?->id, 'author_name' => $name, 'from_customer' => $fromCustomer])->save();

        return $comment->setRelation('agreement', $record)->load('user:id,name,role');
    }

    private function portalRecord(User $user, int $agreement): Agreement
    {
        abort_unless($user->role === UserRole::Customer && $user->customer_account_id !== null, 403);
        $record = Agreement::query()->where('customer_account_id', $user->customer_account_id)->forCustomers()->findOrFail($agreement);
        abort_unless($user->hasPortalPermission(Agreement::RIGHTS[$record->kind]), 404);

        return $record;
    }

    private function publicRecord(string $kind, int $agreement, string $hash): Agreement
    {
        abort_unless(in_array($kind, Agreement::KINDS, true), 404);
        $record = Agreement::query()->where('kind', $kind)->forCustomers()->find($agreement);
        abort_unless($record !== null && hash_equals((string) $record->public_hash, $hash), 404);

        return $record;
    }

    private function notifyStaff(Agreement $record, AgreementComment $comment): void
    {
        CrmNotification::send(array_filter([$record->created_by, $record->assigned_to]), null, 'agreement.comment',
            "{$comment->present()['author']} commented on {$record->kind} {$record->number()}", Str::limit($comment->body, 200), "/admin/agreements/{$record->id}");
    }

    private function emailCustomer(Agreement $record, AgreementComment $comment): void
    {
        if ($record->customer_account_id !== null) {
            Notification::send(CustomerMail::recipients($record->customer_account_id, Agreement::RIGHTS[$record->kind]), new AgreementCommentMail($comment));
        } elseif (is_string($email = $record->to_email ?: $record->lead?->email) && $email !== '') {
            Notification::route('mail', [$email => $record->to_name ?: $record->lead?->name])->notify((new AgreementCommentMail($comment))->locale(User::languageOfEmail($email)));
        }
    }
}
