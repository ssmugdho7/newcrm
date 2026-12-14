<?php

namespace App\Support;

use App\Enums\UserRole;
use App\Models\RecordActivity;
use App\Models\SalesDocument;
use App\Models\User;
use App\Notifications\CustomerDocumentMail;
use App\Support\Phone\AutomaticTexts;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Facades\Notification;

/** Who on a customer account receives which email: contacts with portal access, the right, and email turned on. */
final class CustomerMail
{
    /** @return Collection<int, User> */
    public static function recipients(int $accountId, string $right): Collection
    {
        return User::query()->where('role', UserRole::Customer)->where('customer_account_id', $accountId)
            ->whereNull('portal_access_disabled_at')->where('email_notifications', true)
            ->whereJsonContains('portal_permissions', $right)->orderBy('id')->get();
    }

    /** Emails a published document to the contacts allowed to see it. Returns how many were sent. */
    public static function sendDocument(SalesDocument $document, bool $overdue = false): int
    {
        $right = PortalPermissions::DOCUMENT_KINDS[$document->kind] ?? null;
        if ($right === null || ! in_array($document->status, ['published'], true)) {
            return 0;
        }
        $recipients = self::recipients($document->customer_account_id, $right);
        Notification::send($recipients, new CustomerDocumentMail($document, $overdue));
        AutomaticTexts::document($document, $overdue);
        $document->forceFill([$overdue ? 'last_reminded_at' : 'last_emailed_at' => now()])->saveQuietly();
        if ($recipients->isNotEmpty()) {
            $who = $recipients->count() === 1 ? '1 contact' : $recipients->count().' contacts';
            RecordActivity::document($document, $overdue ? 'reminder.sent' : 'emailed',
                ($overdue ? 'Sent an overdue reminder to ' : 'Emailed the '.RecordActivity::kindLabel($document->kind).' to ').$who);
        }

        return $recipients->count();
    }

    /** @return Collection<int, User> Active administrators and staff with the support grant. */
    public static function supportManagers(): Collection
    {
        return User::query()->whereNull('disabled_at')->where(fn ($query) => $query->where('role', UserRole::Admin)
            ->orWhere(fn ($staff) => $staff->where('role', UserRole::Staff)->whereJsonContains('permissions', Permissions::SUPPORT_MANAGE)))
            ->get();
    }
}
