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
        $mail = (new MailMessage)->subject("Purchase order {$order->number()} from {$brand}")
            ->greeting('Hello,')
            ->line("{$brand} sent you purchase order {$order->number()}: {$order->title}.");
        if (filled($order->vendor_message)) {
            $mail->line((string) $order->vendor_message);
        }

        return $mail->line('Open the order to see every line and confirm that you received it.')
            ->action('View the order', $base.$order->publicPath());
    }
}
