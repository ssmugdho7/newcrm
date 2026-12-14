<?php

namespace App\Support\Phone;

use App\Models\Agreement;
use App\Models\Appointment;
use App\Models\CustomerAccount;
use App\Models\SalesDocument;
use App\Models\SalesPayment;
use App\Support\CustomerMail;
use App\Support\PortalPermissions;
use Illuminate\Support\Collection;

/**
 * The automatic texts, sent next to the matching email. Each goes to the contacts who get that
 * email and have a phone number, or the account's main phone when none of them has one.
 */
final class AutomaticTexts
{
    public static function document(SalesDocument $document, bool $overdue = false): void
    {
        $trigger = $overdue ? 'invoice_overdue' : ($document->kind === 'estimate' ? 'estimate_sent' : ($document->kind === 'invoice' ? 'invoice_sent' : null));
        $right = PortalPermissions::DOCUMENT_KINDS[$document->kind] ?? null;
        if ($trigger === null || $right === null || $document->customer_account_id === null || $document->status !== 'published') {
            return;
        }
        $path = $document->publicPath();
        self::toAccount($trigger, (int) $document->customer_account_id, $right, [
            'document_number' => $document->number(),
            'document_total' => self::money($document->total_cents),
            'document_balance' => self::money($document->balanceCents()),
            'document_due_date' => $document->due_date?->format('M j, Y') ?? '',
            'document_link' => $path ? self::link($path) : self::link('/sign-in'),
        ]);
    }

    public static function payment(SalesPayment $payment): void
    {
        $invoice = $payment->document;
        if (! $invoice || $invoice->customer_account_id === null || $payment->method === 'credit') {
            return;
        }
        self::toAccount('payment_received', (int) $invoice->customer_account_id, PortalPermissions::INVOICES, [
            'payment_amount' => self::money($payment->amount_cents),
            'document_number' => $invoice->number(),
        ]);
    }

    public static function agreement(Agreement $agreement): void
    {
        $values = ['agreement_title' => $agreement->title, 'agreement_link' => self::link($agreement->publicPath())];
        if ($agreement->customer_account_id !== null) {
            self::toAccount('contract_sent', (int) $agreement->customer_account_id, Agreement::RIGHTS[$agreement->kind], $values);
        } elseif ($agreement->lead) {
            Texts::automatic('contract_sent', $agreement->lead->phone, [...self::base(), 'contact_first_name' => self::first($agreement->lead->name), ...$values],
                ['type' => 'lead', 'id' => $agreement->lead->id]);
        }
    }

    /** The day-before reminder for one visit, to its customer account or lead. */
    public static function appointment(Appointment $appointment): int
    {
        $start = $appointment->starts_at->setTimezone('America/New_York');
        $values = ['appointment_date' => $start->format('l, M j'), 'appointment_time' => $start->format('g:i A'), 'appointment_title' => (string) $appointment->title];
        if ($appointment->customer_account_id) {
            return self::toAccount('appointment_reminder', (int) $appointment->customer_account_id, PortalPermissions::PROJECTS, $values);
        }
        $phone = $appointment->contact_phone ?? $appointment->lead?->phone;
        $name = $appointment->contact_name ?? $appointment->lead?->name ?? '';
        $subject = $appointment->lead ? ['type' => 'lead', 'id' => $appointment->lead->id] : null;

        return Texts::automatic('appointment_reminder', $phone, [...self::base(), 'contact_first_name' => self::first($name), ...$values], $subject) ? 1 : 0;
    }

    private static function toAccount(string $trigger, int $accountId, string $right, array $values): int
    {
        $sent = 0;
        foreach (self::phones($accountId, $right) as $phone => $name) {
            $sent += Texts::automatic($trigger, $phone, [...self::base(), 'contact_first_name' => self::first($name), ...$values], ['type' => 'customer', 'id' => $accountId]) ? 1 : 0;
        }

        return $sent;
    }

    /** @return Collection<string, string> E.164 number => name */
    private static function phones(int $accountId, string $right): Collection
    {
        $phones = CustomerMail::recipients($accountId, $right)->mapWithKeys(fn ($contact) => [(string) PhoneNumber::normalize($contact->contact_phone) => $contact->name])
            ->forget('');
        if ($phones->isEmpty()) {
            $account = CustomerAccount::query()->find($accountId);
            $main = PhoneNumber::normalize($account?->phone);
            if ($main !== null) {
                $phones = collect([$main => (string) $account->name]);
            }
        }

        return $phones;
    }

    /** @return array<string, string> */
    private static function base(): array
    {
        return ['company_name' => (string) config('app.name')];
    }

    private static function first(string $name): string
    {
        return strtok(trim($name), ' ') ?: 'there';
    }

    private static function money(int $cents): string
    {
        return '$'.number_format($cents / 100, 2);
    }

    private static function link(string $path): string
    {
        return rtrim((string) config('crm.frontend_url'), '/').$path;
    }
}
