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
        $crew = $update->user?->name ?? 'Our crew';
        $base = rtrim((string) config('crm.frontend_url'), '/');

        $message = (new MailMessage)->greeting("Hello {$notifiable->name},");
        if ($update->kind === 'on_the_way') {
            $message->subject("{$brand} is on the way")
                ->line("{$crew} is on the way for {$visit->title}".($update->eta_minutes ? " and should arrive in about {$update->eta_minutes} minutes." : '.'));
        } else {
            $message->subject("{$brand} has arrived")->line("{$crew} has arrived for {$visit->title}.");
        }
        if ($update->note) {
            $message->line($update->note);
        }

        return $message->line("You can see your upcoming visits when you sign in at {$base}/sign-in.");
    }
}
