<?php

namespace App\Notifications;

use App\Models\VendorContract;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

/** Sends a subcontract to the subcontractor with the private link to read and sign it. */
class VendorContractMail extends Notification implements ShouldQueue
{
    use Queueable;

    public function __construct(public readonly VendorContract $contract)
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
        $contract = $this->contract;
        $brand = config('app.name');
        $base = rtrim((string) config('crm.frontend_url'), '/');

        $words = ['number' => $contract->number(), 'title' => $contract->title, 'company' => $brand];

        return (new MailMessage)->subject(__('Subcontract :number from :company', $words))
            ->greeting(__('Hello,'))
            ->line(__(':company sent you subcontract :number: :title.', $words))
            ->line(__('Please read it and sign it online, or decline it.'))
            ->action(__('Read and sign'), $base.$contract->publicPath());
    }
}
