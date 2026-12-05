<?php

namespace App\Notifications;

use App\Models\Agreement;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

/** Sends a contract or proposal to a customer contact or a lead, with the link to read and sign it. */
class AgreementMail extends Notification implements ShouldQueue
{
    use Queueable;

    public function __construct(public readonly Agreement $agreement)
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
        $agreement = $this->agreement;
        $brand = config('app.name');
        $base = rtrim((string) config('crm.frontend_url'), '/');
        $name = $notifiable->name ?? null;
        $message = (new MailMessage)->subject(ucfirst($agreement->kind)." {$agreement->number()} from {$brand}")
            ->greeting($name ? "Hello {$name}," : 'Hello,')
            ->line("{$brand} sent you {$agreement->kind} {$agreement->number()}: {$agreement->title}.");
        if ($agreement->valid_until) {
            $message->line('It is open until '.$agreement->valid_until->format('F j, Y').'.');
        }

        return $message->action('Read and sign', $base.$agreement->publicPath());
    }
}
