<?php

namespace App\Notifications;

use App\Models\CompanyProfile;
use App\Models\SolarProposal;
use App\Support\ReaderDate;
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
        $mail = (new MailMessage)->subject(__('Your solar proposal from :company', ['company' => $brand]))
            ->greeting(__('Hello :name,', ['name' => $analysis?->first_name ?: __('there')]))
            ->line(__(':company prepared a solar proposal for :address.', ['company' => $brand, 'address' => $analysis?->fullAddress() ?: __('your home')]));
        foreach (preg_split('/\R{2,}/', trim((string) $this->note)) ?: [] as $paragraph) {
            if (trim($paragraph) !== '') {
                $mail->line(trim($paragraph));
            }
        }
        if ($proposal->expires_on) {
            $mail->line(__('It is open until :date.', ['date' => ReaderDate::day($proposal->expires_on)]));
        }

        return $mail->action(__('View your proposal'), $base.$proposal->publicPath());
    }
}
