<?php

namespace App\Notifications;

use App\Models\AgreementComment;
use App\Models\CompanyProfile;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;
use Illuminate\Support\Str;

/** Tells the customer that staff commented on their contract or proposal. */
class AgreementCommentMail extends Notification implements ShouldQueue
{
    use Queueable;

    public function __construct(public readonly AgreementComment $comment)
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
        $agreement = $this->comment->agreement;
        $brand = CompanyProfile::current()->name ?: config('app.name');
        $base = rtrim((string) config('crm.frontend_url'), '/');
        $name = $notifiable->name ?? null;

        $document = ['document' => __($agreement->kind).' '.$agreement->number(), 'title' => $agreement->title, 'company' => $brand];

        return (new MailMessage)->subject(__('New comment on :document', $document))
            ->greeting($name ? __('Hello :name,', ['name' => $name]) : __('Hello,'))
            ->line(__(':company commented on :document: :title.', $document))
            ->line(Str::limit($this->comment->body, 500))
            ->action(__('Read and reply'), $base.$agreement->publicPath());
    }
}
