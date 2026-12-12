<?php

namespace App\Notifications;

use App\Models\Appointment;
use App\Models\CompanyProfile;
use App\Support\EmailTemplates;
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
        $values = ['contact_name' => $visit->contact_name ?: 'there', 'company' => $brand, 'service' => $visit->title, 'when' => $when,
            'staff' => $with, 'note' => $this->note];
        $button = $visit->public_key && $this->kind !== 'declined';

        return EmailTemplates::message('booking.'.$this->kind, $values, $button ? 'See or cancel your booking' : null, $button ? $base.'/booking/'.$visit->public_key : null);
    }
}
