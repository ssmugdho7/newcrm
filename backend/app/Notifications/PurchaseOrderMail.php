<?php

namespace App\Notifications;

use App\Models\CompanyProfile;
use App\Models\PurchaseOrder;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

/** Sends a purchase order to the vendor with the private link to read it and confirm they received it. */
class PurchaseOrderMail extends Notification implements ShouldQueue
{
    use Queueable;

    public function __construct(public readonly PurchaseOrder $order)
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
        $order = $this->order;
        $brand = CompanyProfile::current()->name ?: config('app.name');
        $base = rtrim((string) config('crm.frontend_url'), '/');
        $words = ['number' => $order->number(), 'title' => $order->title, 'company' => $brand];
        $mail = (new MailMessage)->subject(__('Purchase order :number from :company', $words))
            ->greeting(__('Hello,'))
            ->line(__(':company sent you purchase order :number: :title.', $words));
        if (filled($order->vendor_message)) {
            $mail->line((string) $order->vendor_message);
        }

        return $mail->line(__('Open the order to see every line and confirm that you received it.'))
            ->action(__('View the order'), $base.$order->publicPath());
    }
}
