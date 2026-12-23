<?php

namespace App\Support;

use App\Models\SupportTicket;
use App\Models\User;
use App\Notifications\TicketAnswered;
use Illuminate\Support\Facades\Notification;

/** Emails an answer to whoever asked, and copies to the people the ticket names. */
final class TicketMail
{
    /** @param list<array{name: string, blob_id: string, size: int}> $files */
    public static function answered(SupportTicket $ticket, string $reply, array $files = []): void
    {
        $contact = $ticket->contact;
        // Contacts open the files in the portal; somebody without an account gets them in the email.
        $mail = new TicketAnswered($ticket, $reply, $contact === null ? $files : []);
        if ($contact !== null && $contact->email_notifications && ! $contact->isDisabled() && $contact->hasPortalPermission(PortalPermissions::SUPPORT)) {
            $contact->notify($mail);

            return;
        }
        // A contact who switched emails off gets none; the people in copy still do.
        $to = $contact === null ? $ticket->guest_email : ($ticket->cc[0] ?? null);
        if (filled($to)) {
            Notification::route('mail', $to)->notify($mail->locale(User::languageOfEmail($to)));
        }
    }
}
