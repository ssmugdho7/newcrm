<?php

namespace App\Notifications;

use App\Models\User;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

/** Email copy of a staff bell notice (assignments, invites, comments, due reminders). */
class CrmAlert extends Notification implements ShouldQueue
{
    use Queueable;

    public function __construct(public readonly string $title, public readonly ?string $body = null, public readonly ?string $url = null)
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
        $message = (new MailMessage)->subject($this->title)->greeting("Hello {$notifiable->name},")->line($this->title);
        if ($this->body !== null && $this->body !== '') {
            $message->line($this->body);
        }
        if ($this->url !== null) {
            $message->action('Open in the CRM', rtrim((string) config('crm.frontend_url'), '/').$this->url);
        }

        return $message->line('You can turn these emails off on your profile page.');
    }
}
