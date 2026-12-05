<?php

namespace App\Notifications;

use App\Models\SupportTicket;
use App\Models\User;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;
use Illuminate\Support\Str;

/** Tells a customer contact that the support team answered their ticket. */
class TicketAnswered extends Notification implements ShouldQueue
{
    use Queueable;

    public function __construct(public readonly SupportTicket $ticket, public readonly string $reply)
    {
        $this->afterCommit();
    }

    /** @return list<string> */
    public function via(User $notifiable): array
    {
        return ['mail'];
    }

    public function toMail(User $notifiable): MailMessage
    {
        return (new MailMessage)
            ->subject("Re: {$this->ticket->subject} [#{$this->ticket->id}]")
            ->greeting("Hello {$notifiable->name},")
            ->line('Our support team replied to your ticket:')
            ->line(Str::limit($this->reply, 1500))
            ->action('Read and reply', rtrim((string) config('crm.frontend_url'), '/').'/portal/support/'.$this->ticket->id);
    }
}
