<?php

namespace App\Notifications;

use App\Models\CustomerAccount;
use App\Models\User;
use App\Support\AccountStatement;
use App\Support\EmailTemplates;
use App\Support\ReaderDate;
use App\Support\StatementPdf;
use Carbon\CarbonImmutable;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;
use Illuminate\Support\HtmlString;
use Illuminate\Support\Number;

/** Sends a contact their account statement for a period, with the PDF attached. */
class StatementMail extends Notification implements ShouldQueue
{
    use Queueable;

    /** @param list<string> $cc */
    public function __construct(public readonly CustomerAccount $account, public readonly string $from, public readonly string $to, public readonly ?string $note = null, public readonly array $cc = [])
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
        [$from, $to] = [CarbonImmutable::parse($this->from), CarbonImmutable::parse($this->to)];
        $base = rtrim((string) config('crm.frontend_url'), '/');
        $statement = AccountStatement::build($this->account, $from, $to);
        $message = EmailTemplates::message('statement.sent', [
            'contact_name' => $notifiable->name, 'company' => config('app.name'), 'customer' => $this->account->name,
            'from' => ReaderDate::day($from), 'to' => ReaderDate::day($to),
            'balance' => (string) Number::currency($statement['balance_due_cents'] / 100, 'USD'), 'portal_url' => $base.'/sign-in',
        ]);
        foreach (preg_split('/\R{2,}/', trim((string) $this->note)) ?: [] as $paragraph) {
            if ($paragraph !== '') {
                $message->line(new HtmlString(nl2br(e($paragraph))));
            }
        }
        if ($this->cc !== []) {
            $message->cc($this->cc);
        }

        return $message->attachData(StatementPdf::render($this->account, $from, $to), StatementPdf::filename($this->account), ['mime' => 'application/pdf']);
    }
}
