<?php

namespace App\Support\Phone;

use App\Models\CustomerAccount;
use App\Models\Lead;
use App\Models\User;

/** US-first phone numbers: normalizing to E.164 and finding which lead or customer a number belongs to. */
final class PhoneNumber
{
    /** "+15551234567" from "(555) 123-4567", "1-555-123-4567" or "+44 20 7946 0958"; null when it isn't a number. */
    public static function normalize(?string $raw): ?string
    {
        if ($raw === null) {
            return null;
        }
        $raw = trim($raw);
        // Drop an extension ("x12", "ext. 12") before reading digits.
        $raw = (string) preg_replace('/\s*(?:x|ext\.?|extension)\s*\d+\s*\z/i', '', $raw);
        $digits = (string) preg_replace('/\D+/', '', $raw);
        if (str_starts_with($raw, '+')) {
            return strlen($digits) >= 8 && strlen($digits) <= 15 ? '+'.$digits : null;
        }
        if (strlen($digits) === 10) {
            return '+1'.$digits;
        }
        if (strlen($digits) === 11 && $digits[0] === '1') {
            return '+'.$digits;
        }

        return null;
    }

    /** "(555) 123-4567" for US numbers, otherwise the E.164 form. */
    public static function display(string $e164): string
    {
        return preg_match('/\A\+1(\d{3})(\d{3})(\d{4})\z/', $e164, $m) === 1 ? "({$m[1]}) {$m[2]}-{$m[3]}" : $e164;
    }

    /**
     * The lead or customer a number belongs to: a customer (account phone or a contact's phone)
     * first, then the most recently updated lead. Numbers are stored as typed, so candidates are
     * narrowed on the last four digits and compared after normalizing.
     *
     * @return array{type: string, id: int}|null
     */
    public static function owner(string $e164): ?array
    {
        $last4 = substr($e164, -4);
        $same = fn (?string $value): bool => self::normalize($value) === $e164;
        $account = CustomerAccount::query()->where('phone', 'like', "%{$last4}%")->get(['id', 'phone'])->first(fn ($row) => $same($row->phone));
        if ($account) {
            return ['type' => 'customer', 'id' => $account->id];
        }
        $contact = User::query()->whereNotNull('customer_account_id')->where('contact_phone', 'like', "%{$last4}%")
            ->get(['id', 'customer_account_id', 'contact_phone'])->first(fn ($row) => $same($row->contact_phone));
        if ($contact) {
            return ['type' => 'customer', 'id' => (int) $contact->customer_account_id];
        }
        $lead = Lead::query()->where('phone', 'like', "%{$last4}%")->latest('updated_at')->get(['id', 'phone'])->first(fn ($row) => $same($row->phone));

        return $lead ? ['type' => 'lead', 'id' => $lead->id] : null;
    }
}
