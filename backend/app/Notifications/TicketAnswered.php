<?php

namespace App\Notifications;

use App\Models\SupportTicket;
use App\Models\User;
use App\Support\EmailTemplates;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Mail\Attachment;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;
use Illuminate\Support\Str;

/** Tells whoever asked that the support team answered their ticket, with a copy to the people the ticket names. */
class TicketAnswered extends Notification implements ShouldQueue
{
    use Queueable;

    /** @param list<array{name: string, blob_id: string, size: int}> $files sent along with the email */
    public function __construct(public readonly SupportTicket $ticket, public readonly string $reply, public readonly array $files = [])
    {
        $this->afterCommit();
    }

    /** @return list<string> */
    public function via(object $notifiable): array
    {
        return ['mail'];
    }

    public function toMail(object $notifiable): MailMessage
    {
        // Somebody without an account answers by email: the portal would only turn them away.
        $contact = $notifiable instanceof User;
        $message = EmailTemplates::message('ticket.answered', [
            'contact_name' => (string) $this->ticket->personName(), 'ticket_subject' => $this->ticket->subject, 'ticket_number' => (string) $this->ticket->id,
            'reply' => Str::limit($this->reply, $contact ? 1500 : 10000),
        ], $contact ? __('Read and reply') : null, $contact ? rtrim((string) config('crm.frontend_url'), '/').'/portal/support/'.$this->ticket->id : null);
        foreach (array_diff($this->ticket->cc ?? [], [Str::lower((string) ($contact ? $notifiable->email : array_key_first((array) $notifiable->routeNotificationFor('mail'))))]) as $copy) {
            $message->cc($copy);
        }
        foreach ($this->files as $file) {
            $message->attach(Attachment::fromStorageDisk('local', 'support-attachments/'.$file['blob_id'])->as($file['name']));
        }

        return $message;
    }
}
