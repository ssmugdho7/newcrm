<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Models\SalesDocument;
use App\Support\PortalPermissions;
use App\Support\SquarePayments;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

/**
 * Paying an invoice by card, from the customer link (no sign-in) or the portal.
 * Only the invoice's own link or a contact with invoice rights on that account can pay it.
 */
class OnlinePaymentController extends Controller
{
    public function publicShow(int $document, string $hash): JsonResponse
    {
        return $this->options($this->linked($document, $hash));
    }

    public function publicPay(Request $request, int $document, string $hash): JsonResponse
    {
        return $this->charge($request, $this->linked($document, $hash));
    }

    public function portalShow(Request $request, int $document): JsonResponse
    {
        return $this->options($this->owned($request, $document));
    }

    public function portalPay(Request $request, int $document): JsonResponse
    {
        return $this->charge($request, $this->owned($request, $document));
    }

    /** Square's event notifications. Unsigned or mis-signed requests are refused. */
    public function webhook(Request $request): Response
    {
        abort_unless(SquarePayments::validWebhook($request->getContent(), $request->header('x-square-hmacsha256-signature')), 403);
        $event = json_decode($request->getContent(), true);
        if (is_array($event)) {
            SquarePayments::handleWebhook($event);
        }

        return response()->noContent();
    }

    private function options(SalesDocument $invoice): JsonResponse
    {
        $choices = SquarePayments::choices($invoice);

        return response()->json(['data' => [
            'enabled' => $choices !== [],
            'choices' => collect($choices)->map(fn (array $choice, string $key): array => ['key' => $key, ...$choice])->values()->all(),
            'square' => $choices === [] ? null : SquarePayments::clientConfig(),
        ]]);
    }

    private function charge(Request $request, SalesDocument $invoice): JsonResponse
    {
        abort_unless(SquarePayments::enabled(), 404);
        $input = $request->validate([
            'choice' => ['required', 'string', 'in:balance,instalment'],
            'source_id' => ['required', 'string', 'max:255', 'regex:/\A[A-Za-z0-9:_\-]+\z/'],
            'idempotency_key' => ['required', 'uuid'],
        ]);

        return response()->json(['data' => SquarePayments::pay($invoice->id, $input['choice'], $input['source_id'], $input['idempotency_key'])]);
    }

    private function linked(int $document, string $hash): SalesDocument
    {
        $invoice = SalesDocument::query()->where('kind', 'invoice')->whereIn('status', ['published', 'void'])->find($document);
        abort_unless($invoice !== null && is_string($invoice->public_hash) && hash_equals($invoice->public_hash, $hash), 404);

        return $invoice;
    }

    private function owned(Request $request, int $document): SalesDocument
    {
        $user = $request->user();
        abort_unless($user->role === UserRole::Customer && $user->customer_account_id !== null && $user->hasPortalPermission(PortalPermissions::INVOICES), 403);

        return SalesDocument::query()->where('kind', 'invoice')->where('customer_account_id', $user->customer_account_id)
            ->whereIn('status', ['published', 'void'])->findOrFail($document);
    }
}
