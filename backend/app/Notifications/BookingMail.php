<?php

namespace App\Notifications;

use App\Models\Appointment;
use App\Models\CompanyProfile;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

/** Tells the person who booked online that the request arrived, was confirmed or could not be kept. */
class BookingMail extends Notification implements ShouldQueue
{
    use Queueable;

    public const KINDS = ['requested', 'confirmed', 'declined'];

    public function __construct(public readonly Appointment $appointment, public readonly string $kind, public readonly ?string $note = null)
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
        $visit = $this->appointment->loadMissing('attendees:id,name');
        $brand = CompanyProfile::current()->name ?: config('app.name');
        $base = rtrim((string) config('crm.frontend_url'), '/');
        $when = $visit->starts_at->setTimezone('America/New_York')->format('l, F j \a\t g:i A').' Eastern time';
        $with = $visit->attendees->first()?->name;
        $message = (new MailMessage)->greeting('Hello '.($visit->contact_name ?: 'there').',');

        match ($this->kind) {
            'requested' => $message->subject("We received your booking request with {$brand}")
                ->line("Thank you. We received your request for {$visit->title} on {$when}".($with ? " with {$with}" : '').'.')
                ->line('It is not confirmed yet. We will email you again once the team confirms it.'),
            'confirmed' => $message->subject("Your appointment with {$brand} is confirmed")
                ->line("Your appointment for {$visit->title} on {$when}".($with ? " with {$with}" : '').' is confirmed.'),
            default => $message->subject("We could not confirm your appointment with {$brand}")
                ->line("We are sorry, we could not keep your request for {$visit->title} on {$when}.")
                ->line('You are welcome to choose another time on our booking page.'),
        };
        if (filled($this->note)) {
            $message->line($this->note);
        }

        return $visit->public_key && $this->kind !== 'declined'
            ? $message->action('See or cancel your booking', $base.'/booking/'.$visit->public_key)
            : $message;
    }
}
