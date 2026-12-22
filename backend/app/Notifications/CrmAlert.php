<?php

namespace App\Notifications;

use App\Models\User;
use App\Support\Phrases;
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
        // The app is in the reader's language here (User::preferredLocale), so the same alert reads in each one's own.
        $title = (string) Phrases::alert($this->title);
        $message = (new MailMessage)->subject($title)->greeting(__('Hello :name,', ['name' => $notifiable->name]))->line($title);
        if ($this->body !== null && $this->body !== '') {
            $message->line(Phrases::detail($this->body));
        }
        if ($this->url !== null) {
            $message->action(__('Open in the CRM'), rtrim((string) config('crm.frontend_url'), '/').$this->url);
        }

        return $message->line(__('You can turn these emails off on your profile page.'));
    }
}
