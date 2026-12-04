<?php

namespace App\Notifications;

use App\Models\User;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

/** Emails a one-time link to the frontend page where the person chooses a password. */
class AccountPasswordLink extends Notification
{
    public function __construct(private readonly string $token, private readonly string $purpose = 'reset') {}

    /** @return list<string> */
    public function via(User $notifiable): array
    {
        return ['mail'];
    }

    public function toMail(User $notifiable): MailMessage
    {
        $base = rtrim((string) config('crm.frontend_url'), '/');
        $path = $notifiable->isStaff() ? '/admin/reset-password' : '/reset-password';
        $url = $base.$path.'?'.http_build_query(['token' => $this->token, 'email' => $notifiable->email]);
        $minutes = (int) config('auth.passwords.users.expire', 60);
        $brand = config('app.name');

        if ($this->purpose === 'invite') {
            return (new MailMessage)
                ->subject("You're invited to {$brand}")
                ->greeting("Hello {$notifiable->name},")
                ->line("An administrator created a {$brand} staff account for you.")
                ->action('Choose your password', $url)
                ->line("This link expires in {$minutes} minutes. Ask an administrator to send a new invite if it expires.");
        }

        return (new MailMessage)
            ->subject("Reset your {$brand} password")
            ->greeting("Hello {$notifiable->name},")
            ->line('We received a request to reset the password for your account.')
            ->action('Choose a new password', $url)
            ->line("This link expires in {$minutes} minutes. If you didn't ask for it, you can ignore this email.");
    }
}
