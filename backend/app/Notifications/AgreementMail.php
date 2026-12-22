<?php

namespace App\Notifications;

use App\Models\Agreement;
use App\Support\ReaderDate;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

/** Sends a contract or proposal to a customer contact or a lead, with the link to read and sign it. */
class AgreementMail extends Notification implements ShouldQueue
{
    use Queueable;

    public function __construct(public readonly Agreement $agreement)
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

        return $message->action(__('Read and sign'), $base.$agreement->publicPath());
    }
}
