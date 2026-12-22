<?php

namespace App\Notifications;

use App\Models\AppointmentUpdate;
use App\Models\CompanyProfile;
use App\Models\User;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

/** Tells a customer contact that the crew is on the way to, or has arrived at, their visit. */
class CrewUpdateMail extends Notification implements ShouldQueue
{
    use Queueable;

    public function __construct(public readonly AppointmentUpdate $update)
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
        $update = $this->update->loadMissing('appointment', 'user');
        $visit = $update->appointment;
        $brand = CompanyProfile::current()->name ?: config('app.name');
        $crew = $update->user?->name ?? __('Our crew');
        $base = rtrim((string) config('crm.frontend_url'), '/');

        $words = ['company' => $brand, 'crew' => $crew, 'visit' => $visit->title, 'minutes' => $update->eta_minutes];

        $message = (new MailMessage)->greeting(__('Hello :name,', ['name' => $notifiable->name]));
        if ($update->kind === 'on_the_way') {
            $message->subject(__(':company is on the way', $words))
                ->line(__($update->eta_minutes ? ':crew is on the way for :visit and should arrive in about :minutes minutes.' : ':crew is on the way for :visit.', $words));
        } else {
            $message->subject(__(':company has arrived', $words))->line(__(':crew has arrived for :visit.', $words));
        }
        if ($update->note) {
            $message->line($update->note);
        }

        return $message->line(__('You can see your upcoming visits when you sign in at :url.', ['url' => $base.'/sign-in']));
    }
}
