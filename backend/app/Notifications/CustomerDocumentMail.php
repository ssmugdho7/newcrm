<?php

namespace App\Notifications;

use App\Models\SalesDocument;
use App\Models\User;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;
use Illuminate\Support\Number;

/** Sends a customer contact an estimate or invoice, or a reminder that an invoice is overdue. */
class CustomerDocumentMail extends Notification implements ShouldQueue
{
    use Queueable;

    public function __construct(public readonly SalesDocument $document, public readonly bool $overdue = false)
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
        $document = $this->document;
        $brand = config('app.name');
        $label = match ($document->kind) {
            'invoice' => 'invoice', 'credit_note' => 'credit note', default => 'estimate'
        };
        $base = rtrim((string) config('crm.frontend_url'), '/');
        $money = fn (int $cents): string => (string) Number::currency($cents / 100, 'USD');

        $message = (new MailMessage)->greeting("Hello {$notifiable->name},");
        if ($this->overdue) {
            $message->subject("Reminder: {$label} {$document->number()} is overdue")
                ->line("Invoice {$document->number()} ({$document->title}) was due on {$document->due_date?->format('F j, Y')}.")
                ->line('Balance due: '.$money($document->balanceCents()).'.');
        } else {
            $message->subject(ucfirst($label)." {$document->number()} from {$brand}")
                ->line("{$brand} sent you {$label} {$document->number()}: {$document->title}.")
                ->line('Total: '.$money($document->total_cents).($document->kind === 'invoice' && $document->due_date ? ', due '.$document->due_date->format('F j, Y').'.' : '.'));
        }
        if ($path = $document->publicPath()) {
            $message->action('View '.$label, $base.$path);
        }

        return $message->line("You can also sign in to the customer portal at {$base}/sign-in to see all your documents.");
    }
}
