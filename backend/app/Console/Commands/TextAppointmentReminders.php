<?php

namespace App\Console\Commands;

use App\Models\Appointment;
use App\Support\Phone\AutomaticTexts;
use App\Support\Phone\PhoneSettings;
use App\Support\Phone\Twilio;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;

/**
 * Texts tomorrow's visits (New York dates) once each, when Twilio is set up and the administrator
 * turned on the appointment reminder text.
 */
#[Signature('crm:text-appointment-reminders')]
#[Description('Text customers and leads the day before their appointment')]
class TextAppointmentReminders extends Command
{
    public function handle(): int
    {
        if (! Twilio::enabled() || ! PhoneSettings::read()['texts']['appointment_reminder']['enabled']) {
            $this->info('Appointment reminder texts are off.');

            return self::SUCCESS;
        }
        $tomorrow = now('America/New_York')->addDay()->startOfDay();
        $texted = 0;
        Appointment::query()->where('status', 'scheduled')->whereNull('reminder_texted_at')
            ->whereBetween('starts_at', [$tomorrow->copy()->utc(), $tomorrow->copy()->endOfDay()->utc()])
            ->with('lead')->orderBy('starts_at')->limit(500)->get()
            ->each(function (Appointment $appointment) use (&$texted): void {
                $texted += AutomaticTexts::appointment($appointment);
                $appointment->forceFill(['reminder_texted_at' => now()])->saveQuietly();
            });
        $this->info("Sent {$texted} appointment reminder texts.");

        return self::SUCCESS;
    }
}
