<?php

namespace App\Notifications;

use App\Models\CompanyProfile;
use App\Models\SolarProposal;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

/** Sends a solar proposal with the private link where the customer reads it and accepts or declines it. */
class SolarProposalMail extends Notification implements ShouldQueue
{
    use Queueable;

    public function __construct(public readonly SolarProposal $proposal, public readonly ?string $note = null)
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
        $proposal = $this->proposal;
        $analysis = $proposal->analysis;
        $brand = CompanyProfile::current()->name ?: config('app.name');
        $base = rtrim((string) config('crm.frontend_url'), '/');
        $mail = (new MailMessage)->subject("Your solar proposal from {$brand}")
            ->greeting('Hello '.($analysis?->first_name ?: 'there').',')
            ->line("{$brand} prepared a solar proposal for ".($analysis?->fullAddress() ?: 'your home').'.');
        foreach (preg_split('/\R{2,}/', trim((string) $this->note)) ?: [] as $paragraph) {
            if (trim($paragraph) !== '') {
                $mail->line(trim($paragraph));
            }
        }
        if ($proposal->expires_on) {
            $mail->line('It is open until '.$proposal->expires_on->format('F j, Y').'.');
        }

        return $mail->action('View your proposal', $base.$proposal->publicPath());
    }
}
