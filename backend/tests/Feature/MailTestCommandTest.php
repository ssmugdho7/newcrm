<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Mail;
use Tests\TestCase;

class MailTestCommandTest extends TestCase
{
    use RefreshDatabase;

    public function test_it_refuses_to_pretend_when_mail_is_only_logged(): void
    {
        config(['mail.default' => 'log']);
        $this->artisan('crm:mail-test', ['email' => 'owner@example.test'])
            ->expectsOutputToContain('nothing leaves the server')->assertFailed();
        $this->artisan('crm:mail-test', ['email' => 'not-an-email'])->assertExitCode(2);
    }

    public function test_it_sends_one_email_without_printing_the_password(): void
    {
        config(['mail.default' => 'smtp', 'mail.mailers.smtp.host' => 'mail.example.test', 'mail.mailers.smtp.port' => 465,
            'mail.mailers.smtp.password' => 'secret-pass', 'mail.from.address' => 'crm@example.test']);
        Mail::fake();
        $this->artisan('crm:mail-test', ['email' => 'owner@example.test'])
            ->expectsOutputToContain('mail.example.test:465')->expectsOutputToContain('Sent to owner@example.test')
            ->doesntExpectOutputToContain('secret-pass')->assertSuccessful();
    }
}
