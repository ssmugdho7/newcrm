<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\Appointment;
use App\Models\CrmNotification;
use App\Models\JobApplication;
use App\Models\Project;
use App\Models\ProjectActivity;
use App\Models\ProjectPermit;
use App\Models\User;
use App\Models\Vendor;
use App\Models\WorkLogEntry;
use App\Modules\AddonRegistry;
use App\Notifications\AccountPasswordLink;
use App\Notifications\BookingMail;
use App\Notifications\VendorPortalMail;
use App\Support\AgreementMerge;
use App\Support\EmailTemplates;
use App\Support\Integrations\Integrations;
use App\Support\Ledger\AccountTypes;
use App\Support\Permissions;
use App\Support\Phone\PhoneSettings;
use App\Support\Phrases;
use App\Support\PortalPermissions;
use App\Support\Solar\SolarSettings;
use App\Support\Telegram\TelegramAlerts;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use Symfony\Component\Finder\SplFileInfo;
use Tests\TestCase;

/** Spanish for staff: their choice of language, what the API answers them, their emails, and complete wording. */
class SpanishTest extends TestCase
{
    use RefreshDatabase;

    private function person(string $locale, UserRole $role = UserRole::Admin, array $more = []): User
    {
        return User::factory()->create(['role' => $role, 'locale' => $locale, ...$more]);
    }

    public function test_administrators_choose_a_staff_members_language_and_staff_choose_their_own(): void
    {
        Notification::fake();
        Sanctum::actingAs($this->person('en'));
        $id = $this->postJson('/api/v1/staff-members', ['name' => 'Luz', 'email' => 'luz@example.com', 'role' => 'staff', 'locale' => 'es'])
            ->assertCreated()->assertJsonPath('data.locale', 'es')->json('data.id');
        $luz = User::findOrFail($id);
        // The invitation is already in the chosen language.
        Notification::assertSentTo($luz, AccountPasswordLink::class, fn ($mail, $channels, $to, $locale): bool => $to->preferredLocale() === 'es');

        $this->patchJson("/api/v1/staff-members/{$id}", ['locale' => 'fr'])->assertUnprocessable()->assertJsonValidationErrors('locale');
        $this->patchJson("/api/v1/staff-members/{$id}", ['locale' => 'en'])->assertOk()->assertJsonPath('data.locale', 'en');
        // Leaving the language out keeps it, and a member without a choice reads English.
        $this->patchJson("/api/v1/staff-members/{$id}", ['name' => 'Luz M'])->assertOk()->assertJsonPath('data.locale', 'en');
        $this->postJson('/api/v1/staff-members', ['name' => 'Sam', 'email' => 'sam@example.com', 'role' => 'staff'])->assertCreated()->assertJsonPath('data.locale', 'en');

        Sanctum::actingAs($luz->fresh());
        $this->patchJson('/api/v1/auth/profile', ['name' => 'Luz M', 'locale' => 'es'])->assertOk();
        $this->assertSame('es', $luz->fresh()->locale);
        // Only administrators change somebody else's.
        $this->patchJson("/api/v1/staff-members/{$id}", ['locale' => 'en'])->assertForbidden();
    }

    public function test_error_messages_come_in_the_readers_language(): void
    {
        $admin = $this->person('es');
        Sanctum::actingAs($admin);
        $this->postJson('/api/v1/staff-members', ['email' => 'nope', 'role' => 'staff'])->assertUnprocessable()
            ->assertJsonPath('errors.name.0', 'El campo nombre es obligatorio.')
            ->assertJsonPath('errors.email.0', 'El campo correo electrónico debe ser una dirección de correo válida.')
            ->assertJsonPath('message', 'El campo nombre es obligatorio. (y 1 error más)');
        $this->patchJson("/api/v1/staff-members/{$admin->id}", ['active' => false])->assertUnprocessable()
            ->assertJsonPath('errors.role.0', 'No puede quitarse su propio acceso de administrador ni desactivarse.');
        $this->assertSame('en', app()->getLocale());

        Sanctum::actingAs($this->person('es', UserRole::Staff));
        $this->postJson('/api/v1/staff-members', [])->assertForbidden()->assertJsonPath('message', 'No tiene permiso para hacer esto.');

        Sanctum::actingAs($this->person('en'));
        $this->postJson('/api/v1/staff-members', ['email' => 'a@example.com', 'role' => 'staff'])->assertJsonPath('errors.name.0', 'The name field is required.');
    }

    public function test_alerts_and_history_are_kept_in_english_and_read_in_each_persons_language(): void
    {
        $ana = $this->person('es');
        $bob = $this->person('en');
        CrmNotification::send([$ana->id, $bob->id], null, 'agreement', 'Contract CT-000004 was accepted', 'Signed by Joe {x} Roe.', '/admin/agreements/4');
        // What a person typed is never changed.
        CrmNotification::send([$ana->id], null, 'reminder.due', 'Reminder: Call the roofer', 'Ask about Tuesday');

        $mails = collect(app('mailer')->getSymfonyTransport()->messages())->map->getOriginalMessage();
        $toAna = $mails->first(fn ($mail): bool => $mail->getTo()[0]->getAddress() === $ana->email);
        $toBob = $mails->first(fn ($mail): bool => $mail->getTo()[0]->getAddress() === $bob->email);
        $this->assertSame('Contract CT-000004 was accepted', $toBob->getSubject());
        $this->assertStringContainsString('Open in the CRM', $toBob->getHtmlBody());
        $this->assertSame(Phrases::alert('Contract CT-000004 was accepted', 'es'), $toAna->getSubject());
        $this->assertNotSame($toBob->getSubject(), $toAna->getSubject());
        foreach (["Hola, {$ana->name}:", 'Firmado por Joe {x} Roe.', 'Abrir en el CRM', 'Puede desactivar estos correos'] as $text) {
            $this->assertStringContainsString($text, html_entity_decode($toAna->getHtmlBody(), ENT_QUOTES));
        }

        $project = Project::factory()->create();
        ProjectActivity::query()->forceCreate(['project_id' => $project->id, 'user_id' => $bob->id, 'action' => 'photo.added', 'summary' => 'added a site photo', 'created_at' => now()]);
        Sanctum::actingAs($ana);
        $rows = $this->getJson('/api/v1/notifications')->assertOk()->json('data');
        $this->assertSame(['Recordatorio: Call the roofer', 'Ask about Tuesday'], [$rows[0]['title'], $rows[0]['body']]);
        $this->assertSame('Firmado por Joe {x} Roe.', $rows[1]['body']);
        $this->getJson("/api/v1/projects/{$project->id}/activity")->assertOk()->assertJsonPath('data.0.summary', 'agregó una foto de la obra');

        Sanctum::actingAs($bob);
        $this->getJson('/api/v1/notifications')->assertJsonPath('data.0.title', 'Contract CT-000004 was accepted');
        $this->getJson("/api/v1/projects/{$project->id}/activity")->assertJsonPath('data.0.summary', 'added a site photo');
    }

    public function test_an_email_follows_the_language_of_who_receives_it_not_of_who_sends_it(): void
    {
        $vendor = Vendor::query()->forceCreate(['name' => 'Shop', 'type' => 'supplier', 'email' => 'shop@example.com']);
        Sanctum::actingAs($this->person('es'));
        $last = fn () => collect(app('mailer')->getSymfonyTransport()->messages())->last()->getOriginalMessage();
        $this->assertSame('en', User::languageOfEmail($vendor->email));
        Notification::route('mail', $vendor->email)->notify((new VendorPortalMail($vendor))->locale(User::languageOfEmail($vendor->email)));
        $this->assertStringContainsString('Open your vendor page', $last()->getHtmlBody());

        $this->person('es', UserRole::Customer, ['email' => 'ana@example.com']);
        $this->assertSame('es', User::languageOfEmail(' Ana@example.com '));
        $visit = (new Appointment)->forceFill(['title' => 'Visita', 'starts_at' => '2027-01-11 15:00:00', 'contact_name' => 'Ana']);
        $mail = app()->make(BookingMail::class, ['appointment' => $visit, 'kind' => 'confirmed']);
        app()->setLocale('es');
        $lines = implode(' ', $mail->toMail((object) [])->introLines);
        app()->setLocale('en');
        $this->assertStringContainsString('para el lunes 11 de enero a las 10:00 AM (hora del Este)', $lines);
    }

    /** Every notice sent to a bare address says which language it uses, or it would follow the sender's screens. */
    public function test_emails_to_a_bare_address_name_their_language(): void
    {
        foreach ($this->sources() as $file) {
            preg_match_all('/Notification::route\(.*?;/s', $file->getContents(), $calls);
            foreach ($calls[0] as $call) {
                $this->assertStringContainsString('->locale(', $call, $file->getRelativePathname());
            }
        }
    }

    public function test_every_email_template_has_spanish_with_the_same_blanks(): void
    {
        $blanks = function (string $text): array {
            preg_match_all('/\{[a-z_]+\}/', $text, $found);

            return collect($found[0])->unique()->sort()->values()->all();
        };
        foreach (EmailTemplates::all() as $key => $template) {
            $this->assertTrue(EmailTemplates::hasLocale($key, 'es'), "{$key} has no Spanish wording.");
            $spanish = EmailTemplates::defaultWording($key, 'es');
            $this->assertSame($blanks($template['subject']), $blanks($spanish['subject']), "{$key} subject");
            $this->assertSame($blanks($template['body']), $blanks($spanish['body']), "{$key} body");
        }
    }

    public function test_spanish_sentences_use_the_same_blanks_as_the_english_ones(): void
    {
        foreach (Phrases::wording() as $list => $lines) {
            foreach ($lines as $english => $spanish) {
                preg_match_all('/\{\w+\}/', $english, $a);
                preg_match_all('/\{\w+\}/', $spanish, $b);
                $this->assertSame([], array_values(array_diff($b[0], $a[0])), "{$list}: {$english}");
                $this->assertSame([], array_values(array_diff($a[0], $b[0])), "{$list}: {$english}");
            }
        }
        foreach (json_decode(File::get(lang_path('es.json')), true) as $english => $spanish) {
            preg_match_all('/:[a-z]\w*/i', $english, $a);
            preg_match_all('/:[a-z]\w*/i', $spanish, $b);
            $this->assertEqualsCanonicalizing(array_unique($a[0]), array_unique($b[0]), $english);
        }
        $rules = fn (array $lines): array => array_keys(Arr::dot(Arr::except($lines, ['custom', 'attributes'])));
        $this->assertSame([], array_diff($rules(require base_path('vendor/laravel/framework/src/Illuminate/Translation/lang/en/validation.php')), $rules(require lang_path('es/validation.php'))));
    }

    /** Error messages, alert titles and email words written in the code. Add Spanish for what this lists. */
    public function test_everything_the_api_says_has_spanish(): void
    {
        $wording = Phrases::wording();
        $known = fn (string $list): array => array_flip(array_map($this->blanked(...), array_keys($wording[$list])));
        [$errors, $alerts, $history, $mail] = [$known('errors'), $known('alerts') + $known('details'), $known('history'), json_decode(File::get(lang_path('es.json')), true)];
        $missing = [];
        foreach ($this->sources() as $file) {
            foreach ($this->sentences($file->getContents()) as [$call, $text]) {
                $has = match ($call) {
                    'send' => isset($alerts[$text]),
                    'record' => isset($history[$text]),
                    '__' => isset($mail[$text]),
                    default => isset($errors[$text]),
                };
                if (! $has) {
                    $missing[] = "{$file->getRelativePathname()}: {$text}";
                }
            }
        }
        $this->assertSame([], array_values(array_unique($missing)), 'Add these to lang/es/phrases.php (or lang/es.json for __()).');
    }

    /** The screens translate these with t(item.label), so the frontend's dictionary has to know them. */
    public function test_labels_the_screens_show_from_the_api_have_spanish(): void
    {
        $known = [];
        foreach (File::glob(base_path('../frontend/src/lib/i18n-es*.ts')) as $file) {
            preg_match_all('/^\s*("(?:[^"\\\\]|\\\\.)*"):/m', File::get($file), $keys);
            $known += array_flip(array_map(json_decode(...), $keys[1]));
        }
        $this->assertGreaterThan(3000, count($known));

        $labels = [];
        $collect = function (mixed $value, string|int $key = '') use (&$collect, &$labels): void {
            if (is_array($value)) {
                foreach ($value as $inner => $item) {
                    $collect($item, is_int($inner) ? $key : $inner);
                }
            } elseif (is_string($value) && in_array($key, ['label', 'description', 'help', 'summary', 'benefits', 'off', 'cost', 'next', 'text', 'group', 'when', 'options', 'permissions', 'note'], true) && preg_match('/^[A-Z"\'].*[a-z]/', $value) === 1) {
                $labels[] = $value;
            }
        };
        foreach ([Permissions::catalog(), PortalPermissions::catalog(), app(AddonRegistry::class)->all(), Integrations::catalog(), PhoneSettings::triggers(),
            TelegramAlerts::events(), AgreementMerge::catalog('contract'), AgreementMerge::catalog('proposal'), SolarSettings::numbers()] as $catalog) {
            $collect($catalog, 'label');
        }
        foreach (EmailTemplates::all() as $template) {
            $collect(Arr::only($template, ['label', 'group', 'description']));
            $collect(array_values($template['fields']), 'label');
        }
        $collect([array_values(JobApplication::STATUSES), JobApplication::POSITIONS, JobApplication::EMPLOYMENT, JobApplication::EDUCATION, array_values(JobApplication::QUESTIONS),
            array_values(ProjectPermit::STAGES), array_values(WorkLogEntry::CATEGORIES), array_values(AccountTypes::GROUPS), array_values(AccountTypes::DETAILS),
            array_column(AccountTypes::TYPES, 'label'), array_column(config('crm_trash.resources', config('crm_trash')), 'label')], 'label');
        $this->assertGreaterThan(300, count($labels));
        $this->assertSame([], array_values(array_unique(array_filter($labels, fn (string $label): bool => ! isset($known[$label])))),
            'Add these to frontend/src/lib/i18n-es-api.ts.');
    }

    /** @return iterable<SplFileInfo> */
    private function sources(): iterable
    {
        return File::allFiles(app_path());
    }

    private function blanked(string $text): string
    {
        return (string) preg_replace('/\{\w+\}/', '{}', $text);
    }

    /**
     * Sentences passed to calls that answer or alert somebody, found by reading the code: whole strings only,
     * with {} for what is filled in. Strings glued together with "." are left out, so check those by hand.
     *
     * @return list<array{string, string}>
     */
    private function sentences(string $code): array
    {
        $tokens = array_values(array_filter(token_get_all($code), fn ($token): bool => ! is_array($token) || ! in_array($token[0], [T_WHITESPACE, T_COMMENT, T_DOC_COMMENT], true)));
        $found = [];
        $stack = [];
        for ($i = 0; $i < count($tokens); $i++) {
            $token = $tokens[$i];
            if ($token === '(') {
                $before = $tokens[$i - 1] ?? null;
                $name = is_array($before) ? $before[1] : '';
                $owner = is_array($tokens[$i - 3] ?? null) ? $tokens[$i - 3][1] : '';
                $stack[] = match (true) {
                    in_array($name, ['withMessages', 'abort', 'abort_if', 'abort_unless', '$fail', '__'], true) => $name,
                    $name === 'send' && $owner === 'CrmNotification' => 'send',
                    $name === 'record' && in_array($owner, ['ProjectActivity', 'RecordActivity'], true) => 'record',
                    default => '',
                };
            } elseif ($token === ')') {
                array_pop($stack);
            }
            $start = $i;
            if (is_array($token) && $token[0] === T_CONSTANT_ENCAPSED_STRING) {
                $text = stripcslashes(substr($token[1], 1, -1));
            } elseif ($token === '"') {
                $text = '';
                $depth = 0;
                for ($i++; $tokens[$i] !== '"' || $depth > 0; $i++) {
                    $part = $tokens[$i];
                    if (is_array($part) && $part[0] === T_CURLY_OPEN) {
                        $depth++;
                        $text .= '{}';
                    } elseif ($part === '}') {
                        $depth--;
                    } elseif ($depth === 0) {
                        $text .= is_array($part) ? ($part[0] === T_VARIABLE ? '{}' : $part[1]) : $part;
                    }
                }
            } else {
                continue;
            }
            $call = end($stack) ?: '';
            [$previous, $next] = [$tokens[$start - 1] ?? null, $tokens[$i + 1] ?? null];
            if ($call === '' || $previous === '.' || $next === '.') {
                continue;
            }
            // For __() the text itself, not a comparison or the values to fill in. Elsewhere a sentence, not a key,
            // a status or a link: it has a space and at least one word of its own.
            if ($call === '__' ? in_array($previous, ['(', '?', ':'], true) : preg_match('/ /', $text) === 1 && preg_match('/[a-z]{2}/i', str_replace('{}', '', $text)) === 1) {
                $found[] = [$call, $text];
            }
        }

        return $found;
    }
}
