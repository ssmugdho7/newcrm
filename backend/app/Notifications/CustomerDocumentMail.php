<?php

namespace App\Notifications;

use App\Models\SalesDocument;
use App\Models\User;
use App\Support\EmailTemplates;
use App\Support\ReaderDate;
use App\Support\SalesPdf;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;
use Illuminate\Support\HtmlString;
use Illuminate\Support\Number;

/** Sends a customer contact an estimate or invoice, or a reminder that an invoice is overdue. */
class CustomerDocumentMail extends Notification implements ShouldQueue
{
    use Queueable;

    /** @param list<string> $cc */
    public function __construct(public readonly SalesDocument $document, public readonly bool $overdue = false, public readonly ?string $note = null, public readonly array $cc = [], public readonly bool $attachPdf = false)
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
        $button = match ($document->kind) {
            'invoice' => 'View invoice', 'credit_note' => 'View credit note', default => 'View estimate'
        };
        $spanish = app()->getLocale() === 'es';
        $base = rtrim((string) config('crm.frontend_url'), '/');
        $money = fn (int $cents): string => (string) Number::currency($cents / 100, 'USD');

        $values = [
            'contact_name' => $notifiable->name, 'company' => $brand, 'portal_url' => $base.'/sign-in',
            'number' => $document->number(), 'title' => $document->title, 'total' => $money($document->total_cents),
            'due_date' => $document->due_date ? ReaderDate::day($document->due_date) : null,
            'balance' => $money($document->balanceCents()),
        ];
        $path = $document->publicPath();

        $message = EmailTemplates::message($this->overdue ? 'invoice.overdue' : $document->kind.'.sent', $values,
            $path ? __($button) : null, $path ? $base.$path : null);
        // The sender's own words, as plain lines under the usual text.
        foreach (preg_split('/\R{2,}/', trim((string) $this->note)) ?: [] as $paragraph) {
            if ($paragraph !== '') {
                $message->line(new HtmlString(nl2br(e($paragraph))));
            }
        }
        if ($this->cc !== []) {
            $message->cc($this->cc);
        }
        if ($this->attachPdf) {
            $message->attachData(SalesPdf::render($document, app()->getLocale()), SalesPdf::filename($document), ['mime' => 'application/pdf']);
        }

        return $message;
    }
}
