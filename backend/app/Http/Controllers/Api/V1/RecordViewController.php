<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Models\Agreement;
use App\Models\CrmNotification;
use App\Models\RecordActivity;
use App\Models\RecordView;
use App\Models\SalesDocument;
use App\Models\User;
use App\Support\Permissions;
use App\Support\PortalPermissions;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

/**
 * "The customer opened it": the page a customer sees reports once it is on their screen, so mail
 * scanners and link previews that only fetch the address don't count. At most one an hour per record.
 */
class RecordViewController extends Controller
{
    public function publicStore(string $kind, int $record, string $hash): Response
    {
        $found = $this->visible($kind)->find($record);
        abort_unless($found !== null && is_string($found->public_hash) && hash_equals($found->public_hash, $hash), 404);

        return $this->record($found, null);
    }

    public function portalStore(Request $request, string $kind, int $record): Response
    {
        $user = $request->user();
        $right = PortalPermissions::DOCUMENT_KINDS[$kind] ?? Agreement::RIGHTS[$kind] ?? null;
        abort_unless($user->role === UserRole::Customer && $user->customer_account_id !== null && $right !== null && $user->hasPortalPermission($right), 403);

        return $this->record($this->visible($kind)->where('customer_account_id', $user->customer_account_id)->findOrFail($record), $user);
    }

    /** For the "Opened by the customer" line on the staff page. */
    public function index(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::SALES_VIEW);
        $input = $request->validate([
            'record_type' => ['required', Rule::in(RecordView::TYPES)],
            'record_id' => ['required', 'integer', 'min:1'],
        ]);
        $query = in_array($input['record_type'], RecordView::SALES, true) ? SalesDocument::query() : Agreement::query();
        $id = $query->where('kind', $input['record_type'])->findOrFail($input['record_id'])->id;
        $views = RecordView::query()->where('record_type', $input['record_type'])->where('record_id', $id);

        return response()->json([
            'data' => (clone $views)->with('user:id,name')->latest('viewed_at')->latest('id')->limit(20)->get()->map(fn (RecordView $view): array => [
                'id' => $view->id, 'via' => $view->via, 'by' => $view->user?->name, 'viewed_at' => $view->viewed_at->toISOString(),
            ]),
            'meta' => ['total' => $views->count()],
        ]);
    }

    private function visible(string $kind): mixed
    {
        return in_array($kind, RecordView::SALES, true)
            ? SalesDocument::query()->where('kind', $kind)->whereIn('status', ['published', 'void'])
            : Agreement::query()->where('kind', $kind)->where('status', '!=', 'draft');
    }

    private function record(SalesDocument|Agreement $record, ?User $user): Response
    {
        $recent = RecordView::query()->where('record_type', $record->kind)->where('record_id', $record->id)->where('viewed_at', '>=', now()->subHour())->exists();
        if (! $recent) {
            (new RecordView)->forceFill([
                'record_type' => $record->kind, 'record_id' => $record->id, 'via' => $user === null ? 'link' : 'portal', 'user_id' => $user?->id, 'viewed_at' => now(),
            ])->save();
            // Whoever wrote it hears about it under the bell, if they may still open it. Not by email: customers reopen things.
            $author = User::query()->whereIn('role', ['admin', 'staff'])->whereNull('disabled_at')->find($record->created_by);
            if ($author !== null && $author->can(Permissions::SALES_VIEW)) {
                CrmNotification::send([$author->id], $user, 'record.viewed',
                    ($user?->name ?? 'The customer').' opened '.RecordActivity::kindLabel($record->kind).' '.$record->number, $record->title,
                    ($record instanceof SalesDocument ? '/admin/sales/' : '/admin/agreements/').$record->id, email: false);
            }
        }

        return response()->noContent();
    }
}
