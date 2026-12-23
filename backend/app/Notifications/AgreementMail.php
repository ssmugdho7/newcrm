<?php

namespace App\Notifications;

use App\Models\Agreement;
use App\Support\AgreementPdf;
use App\Support\ReaderDate;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;
use Illuminate\Support\HtmlString;

/** Sends a contract or proposal to a customer contact or a lead, with the link to read and sign it. */
class AgreementMail extends Notification implements ShouldQueue
{
    use Queueable;

    /** @param list<string> $cc */
    public function __construct(public readonly Agreement $agreement, public readonly ?string $note = null, public readonly array $cc = [], public readonly bool $attachPdf = false)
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
        $agreement = $this->agreement;
        $brand = config('app.name');
        $base = rtrim((string) config('crm.frontend_url'), '/');
        $name = $notifiable->name ?? null;
        $document = ['document' => __($agreement->kind).' '.$agreement->number(), 'title' => $agreement->title, 'company' => $brand];
        $message = (new MailMessage)->subject(ucfirst(__(':document from :company', $document)))
            ->greeting($name ? __('Hello :name,', ['name' => $name]) : __('Hello,'))
            ->line(__(':company sent you :document: :title.', $document));
        if ($agreement->valid_until) {
            $message->line(__('It is open until :date.', ['date' => ReaderDate::day($agreement->valid_until)]));
        }

        // The sender's own words, as plain lines.
        foreach (preg_split('/\R{2,}/', trim((string) $this->note)) ?: [] as $paragraph) {
            if ($paragraph !== '') {
                $message->line(new HtmlString(nl2br(e($paragraph))));
            }
        }
        if ($this->cc !== []) {
            $message->cc($this->cc);
        }
        if ($this->attachPdf) {
            $message->attachData(AgreementPdf::render($agreement, false), AgreementPdf::filename($agreement), ['mime' => 'application/pdf']);
        }

        return $message->action(__('Read and sign'), $base.$agreement->publicPath());
    }
}
