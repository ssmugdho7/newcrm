<?php

namespace App\Console\Commands;

use App\Models\CompanyProfile;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Validator;
use Throwable;

/**
 * Sends one email straight away (not through the queue) to check the MAIL_* settings after they are put
 * in the server .env. It prints which mailer and sender are used, never the password, and the error if sending fails.
 */
#[Signature('crm:mail-test {email : Where to send the test email}')]
#[Description('Send a test email to check the mail settings')]
class SendTestEmail extends Command
{
    public function handle(): int
    {
        $email = (string) $this->argument('email');
        if (Validator::make(['email' => $email], ['email' => ['required', 'email:rfc']])->fails()) {
            $this->error('Give a valid email address.');

            return self::INVALID;
        }
        $mailer = (string) config('mail.default');
        $from = (string) config('mail.from.address');
        $this->line("Mailer: {$mailer}".($mailer === 'smtp' ? ' ('.config('mail.mailers.smtp.host').':'.config('mail.mailers.smtp.port').')' : ''));
        $this->line("Sender: {$from}");
        if (in_array($mailer, ['log', 'array'], true)) {
            $this->warn("The mailer is \"{$mailer}\", so nothing leaves the server. Set MAIL_MAILER=smtp and the other MAIL_* values in .env, then run php artisan config:cache.");

            return self::FAILURE;
        }
        $brand = CompanyProfile::current()->name ?: config('app.name');
        try {
            Mail::raw("This is a test from {$brand}'s CRM. If you can read it, email from the CRM works.", function ($message) use ($email, $brand): void {
                $message->to($email)->subject("{$brand} CRM test email");
            });
        } catch (Throwable $error) {
            $this->error('Sending failed: '.$error->getMessage());

            return self::FAILURE;
        }
        $this->info("Sent to {$email}. Check that inbox, and the spam folder.");

        return self::SUCCESS;
    }
}
