<?php

namespace App\Notifications;

use App\Models\CompanyProfile;
use App\Models\Vendor;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

/** Sends a vendor the private link to their portal. */
class VendorPortalMail extends Notification implements ShouldQueue
{
    use Queueable;

    public function __construct(public readonly Vendor $vendor)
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
        $brand = CompanyProfile::current()->name ?: config('app.name');
        $base = rtrim((string) config('crm.frontend_url'), '/');

        return (new MailMessage)->subject(__('Your vendor page with :company', ['company' => $brand]))
            ->greeting(__('Hello,'))
            ->line(__(':company set up a page where you can see your purchase orders, subcontracts and bills with us, and send us documents such as your certificate of insurance.', ['company' => $brand]))
            ->line(__('Keep this link private. Anyone who has it can see these records.'))
            ->action(__('Open your vendor page'), $base.$this->vendor->portalPath());
    }
}
