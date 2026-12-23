<?php

namespace App\Notifications;

use App\Models\User;
use App\Support\EmailTemplates;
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

        $invite = $this->purpose !== 'reset';

        return EmailTemplates::message(['invite' => 'password.invite', 'contact' => 'account.invite'][$this->purpose] ?? 'password.reset',
            ['name' => $notifiable->name, 'company' => $brand, 'minutes' => (string) $minutes, 'portal_url' => $base.'/sign-in'],
            __($invite ? 'Choose your password' : 'Choose a new password'), $url);
    }
}
