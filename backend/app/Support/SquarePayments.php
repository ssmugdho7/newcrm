<?php

namespace App\Support;

use App\Enums\UserRole;
use App\Models\CrmNotification;
use App\Models\RecordActivity;
use App\Models\SalesDocument;
use App\Models\SalesPayment;
use App\Models\User;
use App\Support\Integrations\Integrations;
use App\Support\Phone\AutomaticTexts;
use App\Support\Telegram\TelegramAlerts;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;

/**
 * Online card payments through Square (the legacy CRM's smart_square_payments module).
 * The browser turns the card into a one-time token with Square's Web Payments SDK; only that
 * token reaches this server, which charges it with the Payments API and records the payment.
 * A signed webhook records payments whose browser request was lost after Square took the money.
 */
class SquarePayments
{
    public static function enabled(): bool
    {
        return filled(Integrations::value('services.square.access_token')) && filled(Integrations::value('services.square.application_id'))
            && filled(Integrations::value('services.square.location_id'))
            && in_array(Integrations::value('services.square.environment'), ['sandbox', 'production'], true);
    }

    /** What the browser needs to show the card form. None of it is secret. */
    public static function clientConfig(): array
    {
        $sandbox = Integrations::value('services.square.environment') !== 'production';

        return [
            'application_id' => (string) Integrations::value('services.square.application_id'),
            'location_id' => (string) Integrations::value('services.square.location_id'),
            'environment' => $sandbox ? 'sandbox' : 'production',
            'script_url' => $sandbox ? 'https://sandbox.web.squarecdn.com/v1/square.js' : 'https://web.squarecdn.com/v1/square.js',
        ];
    }

    /**
     * The amounts the customer may pay now: the whole balance, and the instalment that is due
     * next when the invoice has a payment schedule and that is less than the balance.
     *
     * @return array<string, array{label: string, amount_cents: int}>
     */
    public static function choices(SalesDocument $invoice): array
    {
        if (! self::payable($invoice)) {
            return [];
        }
        $balance = $invoice->balanceCents();
        $choices = ['balance' => ['label' => 'Pay the balance', 'amount_cents' => $balance]];
        foreach ($invoice->installments() as $step) {
            $left = $step['amount_cents'] - $step['paid_cents'];
            if ($left > 0) {
                if ($left < $balance) {
                    $choices['instalment'] = ['label' => 'Pay '.$step['label'], 'amount_cents' => $left];
                }
                break;
            }
        }

        return $choices;
    }

    public static function payable(SalesDocument $invoice): bool
    {
        return self::enabled() && $invoice->kind === 'invoice' && $invoice->status === 'published' && $invoice->balanceCents() > 0;
    }

    /**
     * Charges the card token for the chosen amount and records the payment. One payment per
     * invoice at a time: the lock stops two tabs from paying the same balance twice.
     *
     * @return array{status: string, payment_id: ?int, amount_cents: int}
     */
    public static function pay(int $invoiceId, string $choice, string $token, string $idempotencyKey): array
    {
        $lock = cache()->lock("square-pay:{$invoiceId}", 60);
        if (! $lock->get()) {
            abort(409, 'A payment for this invoice is already in progress. Wait a moment and reload.');
        }
        try {
            $invoice = SalesDocument::query()->findOrFail($invoiceId);
            $choices = self::choices($invoice);
            abort_if($choices === [], 409, 'This invoice has nothing left to pay online.');
            $amount = $choices[$choice]['amount_cents'] ?? throw ValidationException::withMessages(['choice' => 'Choose what to pay.']);

            try {
                $response = Http::withToken((string) Integrations::value('services.square.access_token'))
                    ->withHeaders(['Square-Version' => (string) config('services.square.version')])
                    ->acceptJson()->timeout(30)
                    ->post(self::apiBase().'/v2/payments', [
                        'source_id' => $token,
                        // Square keeps the key for 24 hours: the same key never charges twice.
                        'idempotency_key' => $idempotencyKey,
                        'amount_money' => ['amount' => $amount, 'currency' => 'USD'],
                        'location_id' => (string) Integrations::value('services.square.location_id'),
                        'reference_id' => 'invoice-'.$invoice->id,
                        'note' => mb_substr('Invoice '.$invoice->number(), 0, 500),
                        'autocomplete' => true,
                    ]);
            } catch (ConnectionException) {
                // The charge may still have gone through; the webhook records it if so.
                abort(503, 'The card service did not answer in time, so the payment could not be confirmed.');
            }

            if ($response->failed()) {
                $error = $response->json('errors.0') ?? [];
                Log::warning('Square payment refused', ['invoice' => $invoice->id, 'status' => $response->status(), 'code' => $error['code'] ?? null]);
                if ($response->status() === 401) {
                    abort(502, 'Card payments are unavailable right now. Your card was not charged.');
                }
                if ($response->status() >= 500) {
                    abort(503, 'The card service had a problem, so the payment could not be confirmed.');
                }
                throw ValidationException::withMessages(['card' => self::declineMessage((string) ($error['code'] ?? ''))]);
            }

            $payment = $response->json('payment') ?? [];
            if (($payment['status'] ?? '') !== 'COMPLETED') {
                // Card payments complete at once; anything else is finished by the webhook.
                return ['status' => 'processing', 'payment_id' => null, 'amount_cents' => $amount];
            }

            $recorded = self::record($invoice->id, (string) $payment['id'], (int) ($payment['amount_money']['amount'] ?? $amount), self::cardNote($payment));

            return ['status' => 'paid', 'payment_id' => $recorded?->id, 'amount_cents' => $amount];
        } finally {
            $lock->release();
        }
    }

    /** True when the body was signed with the webhook subscription's key for the configured URL. */
    public static function validWebhook(string $body, ?string $signature): bool
    {
        $key = (string) Integrations::value('services.square.webhook_signature_key');
        $url = Integrations::squareWebhookUrl();
        if ($key === '' || $url === '' || ! is_string($signature) || $signature === '') {
            return false;
        }

        return hash_equals(base64_encode(hash_hmac('sha256', $url.$body, $key, true)), $signature);
    }

    /** Records a completed payment from a webhook, if it belongs to one of our invoices. */
    public static function handleWebhook(array $event): void
    {
        if (! in_array($event['type'] ?? '', ['payment.created', 'payment.updated'], true)) {
            return;
        }
        $payment = $event['data']['object']['payment'] ?? null;
        if (! is_array($payment) || ($payment['status'] ?? '') !== 'COMPLETED' || ($payment['location_id'] ?? '') !== Integrations::value('services.square.location_id')
            || ($payment['amount_money']['currency'] ?? '') !== 'USD' || ! preg_match('/\Ainvoice-(\d{1,18})\z/', (string) ($payment['reference_id'] ?? ''), $match)) {
            return;
        }
        self::record((int) $match[1], (string) ($payment['id'] ?? ''), (int) ($payment['amount_money']['amount'] ?? 0), self::cardNote($payment));
    }

    /** Saves the payment once per Square payment ID and tells the people who manage sales. */
    public static function record(int $invoiceId, string $squareId, int $amount, string $note): ?SalesPayment
    {
        if ($squareId === '' || strlen($squareId) > 64 || $amount < 1) {
            return null;
        }
        $payment = DB::transaction(function () use ($invoiceId, $squareId, $amount, $note): ?SalesPayment {
            $invoice = SalesDocument::query()->lockForUpdate()->find($invoiceId);
            if ($invoice === null || $invoice->kind !== 'invoice' || SalesPayment::withTrashed()->where('external_id', $squareId)->exists()) {
                return null;
            }
            $payment = new SalesPayment;
            $payment->forceFill([
                'sales_document_id' => $invoice->id, 'amount_cents' => $amount, 'paid_on' => BusinessDay::date(),
                'method' => 'square', 'reference' => $squareId, 'note' => $note, 'recorded_by' => null, 'external_id' => $squareId,
            ])->save();
            // The money was taken, so it counts in full even if the balance changed meanwhile.
            $invoice->forceFill(['paid_cents' => $invoice->paid_cents + $amount])->save();
            RecordActivity::document($invoice, 'payment.online', 'Customer paid '.RecordActivity::money($amount).' online by card', actorName: RecordActivity::CUSTOMER);

            return $payment;
        }, 3);

        if ($payment !== null) {
            $invoice = $payment->document;
            AutomaticTexts::payment($payment);
            TelegramAlerts::payment($payment);
            $managers = User::query()->whereIn('role', [UserRole::Admin->value, UserRole::Staff->value])->whereNull('disabled_at')->get()
                ->filter(fn (User $user): bool => $user->hasPermission(Permissions::SALES_MANAGE))->pluck('id');
            CrmNotification::send($managers, null, 'invoice.paid_online',
                'Invoice '.$invoice->number().' was paid online', '$'.number_format($amount / 100, 2).' by card through Square.', '/admin/sales/'.$invoice->id);
        }

        return $payment;
    }

    private static function apiBase(): string
    {
        return Integrations::value('services.square.environment') === 'production' ? 'https://connect.squareup.com' : 'https://connect.squareupsandbox.com';
    }

    private static function cardNote(array $payment): string
    {
        $card = $payment['card_details']['card'] ?? [];
        $brand = ucwords(strtolower(str_replace('_', ' ', (string) ($card['card_brand'] ?? 'Card'))));
        $last4 = preg_match('/\A\d{4}\z/', (string) ($card['last_4'] ?? '')) ? ' ending '.$card['last_4'] : '';

        return mb_substr("Paid online: {$brand}{$last4}", 0, 500);
    }

    private static function declineMessage(string $code): string
    {
        return match ($code) {
            'CVV_FAILURE', 'INVALID_CARD', 'INVALID_EXPIRATION', 'INVALID_EXPIRATION_DATE', 'INVALID_EXPIRATION_YEAR', 'INVALID_CARD_DATA' => 'The card details don\'t match. Check the number, expiry date and security code.',
            'ADDRESS_VERIFICATION_FAILURE', 'INVALID_POSTAL_CODE' => 'The ZIP code doesn\'t match the card. Check it and try again.',
            'INSUFFICIENT_FUNDS' => 'The card was declined for insufficient funds. Try another card.',
            'CARD_EXPIRED' => 'This card has expired. Try another card.',
            'IDEMPOTENCY_KEY_REUSED' => 'This payment was already sent. Reload the page to see the balance.',
            default => 'The card was declined. Try another card or contact us.',
        };
    }
}
