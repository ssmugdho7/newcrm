<?php

namespace App\Support\Phone;

use App\Models\CrmSetting;
use App\Models\User;

/**
 * Workspace phone settings, stored in crm_settings under "phone": who rings for incoming calls,
 * the greeting, voicemail and recording, the call results staff pick from, and the automatic texts.
 */
final class PhoneSettings
{
    public const KEY = 'phone';

    /**
     * Automatic texts, as the legacy core SMS triggers had them. Each is off until an administrator
     * turns it on. Merge fields in braces are filled when the text is sent.
     *
     * @return array<string, array{label: string, description: string, body: string, fields: list<string>}>
     */
    public static function triggers(): array
    {
        return [
            'appointment_reminder' => ['label' => 'Appointment reminder', 'description' => 'The day before a visit, to the customer or lead it is booked with.',
                'body' => 'Hi {contact_first_name}, this is a reminder of your appointment with {company_name} on {appointment_date} at {appointment_time}. Reply to this text if you need to change it.',
                'fields' => ['contact_first_name', 'company_name', 'appointment_date', 'appointment_time', 'appointment_title']],
            'estimate_sent' => ['label' => 'Estimate sent', 'description' => 'When staff email an estimate, also by text to the contacts who may see it.',
                'body' => 'Hi {contact_first_name}, {company_name} sent you estimate {document_number} for {document_total}. View it here: {document_link}',
                'fields' => ['contact_first_name', 'company_name', 'document_number', 'document_total', 'document_link']],
            'invoice_sent' => ['label' => 'Invoice sent', 'description' => 'When staff email an invoice, also by text.',
                'body' => 'Hi {contact_first_name}, {company_name} sent you invoice {document_number} for {document_total}, due {document_due_date}. View and pay it here: {document_link}',
                'fields' => ['contact_first_name', 'company_name', 'document_number', 'document_total', 'document_due_date', 'document_link']],
            'invoice_overdue' => ['label' => 'Overdue invoice reminder', 'description' => 'With the automatic overdue reminder email, when those reminders are on.',
                'body' => 'Hi {contact_first_name}, invoice {document_number} from {company_name} is past due. Balance: {document_balance}. Pay it here: {document_link}',
                'fields' => ['contact_first_name', 'company_name', 'document_number', 'document_balance', 'document_link']],
            'payment_received' => ['label' => 'Payment received', 'description' => 'When a payment is recorded or paid online.',
                'body' => 'Thank you {contact_first_name}! {company_name} received your payment of {payment_amount} for invoice {document_number}.',
                'fields' => ['contact_first_name', 'company_name', 'payment_amount', 'document_number']],
            'contract_sent' => ['label' => 'Contract or proposal sent', 'description' => 'When staff send a contract or proposal for signature.',
                'body' => 'Hi {contact_first_name}, {company_name} sent you {agreement_title} to review and sign: {agreement_link}',
                'fields' => ['contact_first_name', 'company_name', 'agreement_title', 'agreement_link']],
        ];
    }

    /** @return list<string> */
    public static function defaultDispositions(): array
    {
        return ['Interested', 'Not interested', 'Call back later', 'Appointment set', 'Left voicemail', 'No answer', 'Wrong number', 'Do not call',
            'Existing customer', 'Service question', 'Billing question', 'Estimate requested', 'Spam', 'Other'];
    }

    /** @return array<string, mixed> */
    public static function defaults(): array
    {
        return [
            // Staff ids whose phones ring together for an incoming call.
            'ring_user_ids' => [],
            'greeting' => 'Thank you for calling. Please hold while we connect you.',
            'ring_seconds' => 25,
            'voicemail' => true,
            'voicemail_prompt' => 'Sorry we missed your call. Please leave a message after the tone and we will call you back.',
            'record_calls' => false,
            'dispositions' => self::defaultDispositions(),
            'texts' => collect(self::triggers())->map(fn (array $trigger): array => ['enabled' => false, 'body' => $trigger['body']])->all(),
        ];
    }

    /** @return array<string, mixed> */
    public static function read(): array
    {
        $saved = (array) CrmSetting::read(self::KEY, []);
        $settings = array_replace(self::defaults(), array_intersect_key($saved, self::defaults()));
        $texts = (array) ($saved['texts'] ?? []);
        foreach (self::triggers() as $key => $trigger) {
            $settings['texts'][$key] = [
                'enabled' => (bool) ($texts[$key]['enabled'] ?? false),
                'body' => is_string($texts[$key]['body'] ?? null) && $texts[$key]['body'] !== '' ? $texts[$key]['body'] : $trigger['body'],
            ];
        }

        return $settings;
    }

    public static function write(array $settings, ?User $by): void
    {
        CrmSetting::write(self::KEY, array_intersect_key($settings, self::defaults()), $by?->id);
    }

    /** Fills {fields} in an automatic text; unknown fields are left out. */
    public static function fill(string $body, array $values): string
    {
        return trim((string) preg_replace_callback('/\{([a-z_]+)\}/', fn (array $m): string => (string) ($values[$m[1]] ?? ''), $body));
    }
}
