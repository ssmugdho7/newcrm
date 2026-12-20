<?php

namespace App\Notifications;

use App\Models\User;
use App\Support\EmailTemplates;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

/** The welcome email a customer gets after creating their own portal account. */
class CustomerWelcomeMail extends Notification implements ShouldQueue
{
    use Queueable;

    public function __construct()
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
        $url = rtrim((string) config('crm.frontend_url'), '/').'/sign-in';

        return EmailTemplates::message('account.welcome',
            ['contact_name' => $notifiable->name, 'company' => config('app.name'), 'email' => $notifiable->email],
            __('Open the customer portal'), $url);
    }
}
