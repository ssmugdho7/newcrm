<?php

namespace App\Support;

use App\Models\EmailTemplate;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Support\Arr;
use Illuminate\Support\Str;

/**
 * Customer-facing email wording that administrators can change. A template is a subject and a body of
 * paragraphs separated by blank lines. The first paragraph is the greeting. {button} marks where the
 * link button goes (at the end when it's missing). {field} names are filled in when the email is sent;
 * a paragraph that uses a field with no value (for example no due date) is left out. HTML shows as
 * typed, and a filled-in value can't add a link.
 */
class EmailTemplates
{
    private const PORTAL = 'You can also sign in to the customer portal at {portal_url} to see all your documents.';

    private const PORTAL_ES = 'También puede iniciar sesión en el portal de clientes en {portal_url} para ver todos sus documentos.';

    /** Languages an email can be written in. English is the default; Spanish goes to customers and staff who chose it. */
    public const LOCALES = ['en', 'es'];

    /**
     * Spanish wording for every template. A visitor who books without an account gets English unless their
     * address belongs to someone who chose Spanish.
     *
     * @return array<string, array{subject: string, body: string}>
     */
    public static function spanish(): array
    {
        return [
            'invoice.sent' => ['subject' => 'Factura {number} de {company}',
                'body' => "Hola, {contact_name}:\n\n{company} le envió la factura {number}: {title}.\n\nTotal: {total}.\n\nVence el {due_date}.\n\n{button}\n\n".self::PORTAL_ES],
            'estimate.sent' => ['subject' => 'Presupuesto {number} de {company}',
                'body' => "Hola, {contact_name}:\n\n{company} le envió el presupuesto {number}: {title}.\n\nTotal: {total}.\n\n{button}\n\n".self::PORTAL_ES],
            'credit_note.sent' => ['subject' => 'Nota de crédito {number} de {company}',
                'body' => "Hola, {contact_name}:\n\n{company} le envió la nota de crédito {number}: {title}.\n\nTotal: {total}.\n\n{button}\n\n".self::PORTAL_ES],
            'invoice.overdue' => ['subject' => 'Recordatorio: la factura {number} está vencida',
                'body' => "Hola, {contact_name}:\n\nLa factura {number} ({title}) venció el {due_date}.\n\nSaldo pendiente: {balance}.\n\n{button}\n\n".self::PORTAL_ES],
            'statement.sent' => ['subject' => 'Estado de cuenta de {company}',
                'body' => "Hola, {contact_name}:\n\nAdjuntamos el estado de cuenta de {customer} del {from} al {to}.\n\nSaldo pendiente: {balance}.\n\n".self::PORTAL_ES],
            'ticket.answered' => ['subject' => 'Re: {ticket_subject} [n.º {ticket_number}]',
                'body' => "Hola, {contact_name}:\n\nNuestro equipo de soporte respondió a su solicitud:\n\n{reply}\n\n{button}"],
            'account.welcome' => ['subject' => 'Bienvenido a {company}',
                'body' => "Hola, {contact_name}:\n\nGracias por crear su cuenta en {company}. En el portal de clientes puede seguir sus proyectos, documentos y solicitudes de soporte.\n\nInicie sesión con {email}.\n\n{button}"],
            'account.invite' => ['subject' => 'Su acceso al portal de clientes de {company}',
                'body' => "Hola, {name}:\n\n{company} creó una cuenta para usted en el portal de clientes, donde puede ver sus proyectos, documentos y facturas.\n\n{button}\n\nEste enlace vence en {minutes} minutos. Si vence, elija la opción de contraseña olvidada en la página de inicio de sesión: {portal_url}."],
            'booking.requested' => ['subject' => 'Recibimos su solicitud de cita con {company}',
                'body' => "Hola, {contact_name}:\n\nGracias. Recibimos su solicitud de {service} para el {when}.\n\nLe atenderá {staff}.\n\nTodavía no está confirmada. Le escribiremos de nuevo cuando el equipo la confirme.\n\n{note}\n\n{button}"],
            'booking.confirmed' => ['subject' => 'Su cita con {company} está confirmada',
                'body' => "Hola, {contact_name}:\n\nSu cita de {service} para el {when} está confirmada.\n\nLe atenderá {staff}.\n\n{note}\n\n{button}"],
            'booking.declined' => ['subject' => 'No pudimos confirmar su cita con {company}',
                'body' => "Hola, {contact_name}:\n\nLo sentimos, no pudimos aceptar su solicitud de {service} para el {when}.\n\nPuede elegir otra hora en nuestra página de citas.\n\n{note}"],
            'password.invite' => ['subject' => 'Le invitaron a {company}',
                'body' => "Hola, {name}:\n\nUn administrador creó una cuenta de personal de {company} para usted.\n\n{button}\n\nEste enlace vence en {minutes} minutos. Si vence, pida a un administrador que le envíe otra invitación."],
            'password.reset' => ['subject' => 'Restablezca su contraseña de {company}',
                'body' => "Hola, {name}:\n\nRecibimos una solicitud para restablecer la contraseña de su cuenta.\n\n{button}\n\nEste enlace vence en {minutes} minutos. Si usted no lo pidió, puede ignorar este correo."],
        ];
    }

    public static function hasLocale(string $key, string $locale): bool
    {
        return $locale === 'en' || array_key_exists($key, self::spanish());
    }

    /** Where a wording is stored: the key itself for English, "key:es" for Spanish. */
    public static function storageKey(string $key, string $locale): string
    {
        return $locale === 'en' ? $key : "{$key}:{$locale}";
    }

    /** @return array{subject: string, body: string} */
    public static function defaultWording(string $key, string $locale = 'en'): array
    {
        $template = $locale === 'es' ? (self::spanish()[$key] ?? null) : null;

        return $template ?? ['subject' => self::all()[$key]['subject'], 'body' => self::all()[$key]['body']];
    }

    /** @return array<string, array{label: string, group: string, description: string, subject: string, body: string, fields: array<string, string>, sample: array<string, string>}> */
    public static function all(): array
    {
        $contact = ['contact_name' => "The contact's name", 'company' => 'Your company name', 'portal_url' => 'The customer sign-in page'];
        $document = $contact + ['number' => 'Document number', 'title' => 'Document title', 'total' => 'Total, with currency', 'due_date' => 'Due date (invoices with one)', 'balance' => 'Amount still owed'];
        $booking = ['contact_name' => 'Name the visitor gave', 'company' => 'Your company name', 'service' => 'What they booked', 'when' => 'Date and time, Eastern time', 'staff' => 'Who they will meet (if chosen)', 'note' => 'The message staff added (if any)'];
        $password = ['name' => "The person's name", 'company' => 'Your company name', 'minutes' => 'Minutes until the link expires'];
        $sampleDocument = ['contact_name' => 'Jordan Lee', 'company' => 'Smart Choice', 'portal_url' => 'https://app.example.com/sign-in', 'number' => 'INV-000123',
            'title' => 'Deck repair', 'total' => '$2,350.00', 'due_date' => 'January 15, 2027', 'balance' => '$1,175.00'];
        $sampleBooking = ['contact_name' => 'Jordan Lee', 'company' => 'Smart Choice', 'service' => 'Free estimate visit', 'when' => 'Monday, January 11 at 10:00 AM Eastern time', 'staff' => 'Alex Rivera', 'note' => ''];

        return [
            'invoice.sent' => ['label' => 'Invoice sent', 'group' => 'Sales', 'description' => 'When staff publish an invoice with "email the customer" or choose Email.',
                'subject' => 'Invoice {number} from {company}',
                'body' => "Hello {contact_name},\n\n{company} sent you invoice {number}: {title}.\n\nTotal: {total}.\n\nDue {due_date}.\n\n{button}\n\n".self::PORTAL,
                'fields' => $document, 'sample' => $sampleDocument],
            'estimate.sent' => ['label' => 'Estimate sent', 'group' => 'Sales', 'description' => 'When staff email an estimate.',
                'subject' => 'Estimate {number} from {company}',
                'body' => "Hello {contact_name},\n\n{company} sent you estimate {number}: {title}.\n\nTotal: {total}.\n\n{button}\n\n".self::PORTAL,
                'fields' => Arr::except($document, ['due_date', 'balance']), 'sample' => ['number' => 'EST-000045'] + $sampleDocument],
            'credit_note.sent' => ['label' => 'Credit note sent', 'group' => 'Sales', 'description' => 'When staff email a credit note.',
                'subject' => 'Credit note {number} from {company}',
                'body' => "Hello {contact_name},\n\n{company} sent you credit note {number}: {title}.\n\nTotal: {total}.\n\n{button}\n\n".self::PORTAL,
                'fields' => Arr::except($document, ['due_date', 'balance']), 'sample' => ['number' => 'CN-000007'] + $sampleDocument],
            'invoice.overdue' => ['label' => 'Overdue reminder', 'group' => 'Sales', 'description' => 'The automatic reminder for an unpaid invoice past its due date, when reminders are on.',
                'subject' => 'Reminder: invoice {number} is overdue',
                'body' => "Hello {contact_name},\n\nInvoice {number} ({title}) was due on {due_date}.\n\nBalance due: {balance}.\n\n{button}\n\n".self::PORTAL,
                'fields' => $document, 'sample' => $sampleDocument],
            'statement.sent' => ['label' => 'Account statement', 'group' => 'Sales', 'description' => "When staff email a customer's account statement. The PDF is attached. This email has no button.",
                'subject' => 'Your account statement from {company}',
                'body' => "Hello {contact_name},\n\nHere is the account statement for {customer} from {from} to {to}. It is attached.\n\nBalance due: {balance}.\n\n".self::PORTAL,
                'fields' => ['contact_name' => "The contact's name", 'company' => 'Your company name', 'customer' => "The customer's name", 'from' => 'First day of the period', 'to' => 'Last day of the period', 'balance' => 'Balance due at the end of the period', 'portal_url' => 'The customer sign-in page'],
                'sample' => ['contact_name' => 'Jordan Lee', 'company' => 'Smart Choice', 'customer' => 'Lee Residence', 'from' => 'Jan 1, 2027', 'to' => 'Mar 31, 2027', 'balance' => '$1,250.00', 'portal_url' => 'https://example.com/sign-in']],
            'ticket.answered' => ['label' => 'Ticket answered', 'group' => 'Support', 'description' => 'When staff reply to a support ticket.',
                'subject' => 'Re: {ticket_subject} [#{ticket_number}]',
                'body' => "Hello {contact_name},\n\nOur support team replied to your ticket:\n\n{reply}\n\n{button}",
                'fields' => ['contact_name' => "The contact's name", 'ticket_subject' => 'Ticket subject', 'ticket_number' => 'Ticket number', 'reply' => 'The reply (up to 1,500 characters)'],
                'sample' => ['contact_name' => 'Jordan Lee', 'ticket_subject' => 'Gutter leak', 'ticket_number' => '214', 'reply' => 'We can come on Tuesday morning. Does 9 AM work?']],
            'booking.requested' => ['label' => 'Booking received', 'group' => 'Booking page', 'description' => 'Sent to a visitor right after they book a time on the booking page.',
                'subject' => 'We received your booking request with {company}',
                'body' => "Hello {contact_name},\n\nThank you. We received your request for {service} on {when}.\n\nYou'll meet {staff}.\n\nIt is not confirmed yet. We will email you again once the team confirms it.\n\n{note}\n\n{button}",
                'fields' => $booking, 'sample' => $sampleBooking],
            'booking.confirmed' => ['label' => 'Booking confirmed', 'group' => 'Booking page', 'description' => 'When staff confirm a booking.',
                'subject' => 'Your appointment with {company} is confirmed',
                'body' => "Hello {contact_name},\n\nYour appointment for {service} on {when} is confirmed.\n\nYou'll meet {staff}.\n\n{note}\n\n{button}",
                'fields' => $booking, 'sample' => ['note' => 'Please park in the driveway.'] + $sampleBooking],
            'booking.declined' => ['label' => 'Booking declined', 'group' => 'Booking page', 'description' => 'When staff decline a booking. This email has no button.',
                'subject' => 'We could not confirm your appointment with {company}',
                'body' => "Hello {contact_name},\n\nWe are sorry, we could not keep your request for {service} on {when}.\n\nYou are welcome to choose another time on our booking page.\n\n{note}",
                'fields' => $booking, 'sample' => $sampleBooking],
            'account.welcome' => ['label' => 'Welcome after sign-up', 'group' => 'Sign-in', 'description' => 'Sent to a customer right after they create their own portal account.',
                'subject' => 'Welcome to {company}',
                'body' => "Hello {contact_name},\n\nThank you for creating your {company} account. In the customer portal you can follow your projects, documents and support requests.\n\nYou sign in with {email}.\n\n{button}",
                'fields' => ['contact_name' => "The contact's name", 'company' => 'Your company name', 'email' => 'The email they sign in with'],
                'sample' => ['contact_name' => 'Jordan Lee', 'company' => 'Smart Choice', 'email' => 'jordan@example.com']],
            'password.reset' => ['label' => 'Password reset link', 'group' => 'Sign-in', 'description' => 'When someone asks to reset their password, or staff send a customer a password link.',
                'subject' => 'Reset your {company} password',
                'body' => "Hello {name},\n\nWe received a request to reset the password for your account.\n\n{button}\n\nThis link expires in {minutes} minutes. If you didn't ask for it, you can ignore this email.",
                'fields' => $password, 'sample' => ['name' => 'Jordan Lee', 'company' => 'Smart Choice', 'minutes' => '60']],
            'account.invite' => ['label' => 'Invitation to the customer portal', 'group' => 'Sign-in', 'description' => 'Sent to a contact when staff give them portal access and let them choose their own password.',
                'subject' => 'Your {company} customer portal account',
                'body' => "Hello {name},\n\n{company} made you an account in the customer portal, where you can see your projects, documents and invoices.\n\n{button}\n\nThis link expires in {minutes} minutes. If it does, choose the forgotten password option on the sign-in page: {portal_url}.",
                'fields' => $password + ['portal_url' => 'The customer sign-in page'], 'sample' => ['name' => 'Maria Lopez', 'company' => 'Smart Choice', 'minutes' => '60', 'portal_url' => 'https://example.com/sign-in']],
            'password.invite' => ['label' => 'Staff invitation', 'group' => 'Sign-in', 'description' => 'When an administrator adds a staff member and sends them an invitation.',
                'subject' => "You're invited to {company}",
                'body' => "Hello {name},\n\nAn administrator created a {company} staff account for you.\n\n{button}\n\nThis link expires in {minutes} minutes. Ask an administrator to send a new invite if it expires.",
                'fields' => $password, 'sample' => ['name' => 'Alex Rivera', 'company' => 'Smart Choice', 'minutes' => '60']],
        ];
    }

    /** @return array{subject: string, body: string, customized: bool, updated_at: ?string} */
    public static function current(string $key, string $locale = 'en'): array
    {
        $locale = self::hasLocale($key, $locale) ? $locale : 'en';
        $default = self::defaultWording($key, $locale);
        $saved = EmailTemplate::query()->where('key', self::storageKey($key, $locale))->first();

        return ['subject' => $saved->subject ?? $default['subject'], 'body' => $saved->body ?? $default['body'],
            'customized' => $saved !== null, 'updated_at' => $saved?->updated_at?->toISOString()];
    }

    /** Field names used in a text that the template doesn't offer. @return list<string> */
    public static function unknownFields(string $key, string $text): array
    {
        preg_match_all('/\{([a-z_]+)\}/', $text, $found);

        return array_values(array_unique(array_diff($found[1], [...array_keys(self::all()[$key]['fields']), 'button'])));
    }

    /**
     * The finished email, using the saved wording (or the given subject and body, for a preview).
     *
     * @param  array<string, string|null>  $values
     * @return array{subject: string, greeting: string, before: list<string>, after: list<string>}
     */
    public static function render(string $key, array $values, ?string $subject = null, ?string $body = null, string $locale = 'en'): array
    {
        $template = $subject === null || $body === null ? self::current($key, $locale) : ['subject' => $subject, 'body' => $body];
        $values = array_map(fn ($value): string => trim((string) $value), $values);
        $fill = fn (string $text, bool $escape): ?string => self::fill($text, $values, $escape);

        $paragraphs = preg_split('/\R\s*\R/', trim(str_replace("\r\n", "\n", $template['body']))) ?: [];
        $before = [];
        $after = [];
        $buttonSeen = false;
        foreach ($paragraphs as $paragraph) {
            if (trim($paragraph) === '{button}') {
                $buttonSeen = true;

                continue;
            }
            if (($line = $fill(trim($paragraph), true)) !== null && $line !== '') {
                $buttonSeen ? $after[] = $line : $before[] = $line;
            }
        }
        $greeting = array_shift($before) ?? '';

        return [
            'subject' => Str::limit(trim(preg_replace('/\s+/', ' ', (string) self::fill($template['subject'], $values, false, true)) ?? ''), 200, ''),
            'greeting' => $greeting, 'before' => $before, 'after' => $after,
        ];
    }

    /** @param  array<string, string|null>  $values */
    public static function message(string $key, array $values, ?string $buttonText = null, ?string $buttonUrl = null, ?string $locale = null): MailMessage
    {
        // Notifications to someone who chose Spanish render inside that locale (User::preferredLocale).
        $locale ??= in_array(app()->getLocale(), self::LOCALES, true) ? app()->getLocale() : 'en';
        $email = self::render($key, $values, locale: $locale);
        $message = (new MailMessage)->subject($email['subject'])->greeting($email['greeting'] !== '' ? $email['greeting'] : ($locale === 'es' ? 'Hola:' : 'Hello,'));
        foreach ($email['before'] as $line) {
            $message->line($line);
        }
        if ($buttonText !== null && $buttonUrl !== null) {
            $message->action($buttonText, $buttonUrl);
        }
        foreach ($email['after'] as $line) {
            $message->line($line);
        }

        return $message;
    }

    /**
     * Fills in {fields}. Returns null when a field used here has no value, so the paragraph is left out.
     * With $keepEmpty (subjects) an empty field becomes nothing instead.
     *
     * @param  array<string, string>  $values
     */
    private static function fill(string $text, array $values, bool $escape, bool $keepEmpty = false): ?string
    {
        $missing = false;
        $filled = preg_replace_callback('/\{([a-z_]+)\}/', function (array $match) use ($values, $escape, &$missing): string {
            if (! array_key_exists($match[1], $values)) {
                return $match[0];
            }
            if ($values[$match[1]] === '') {
                $missing = true;

                return '';
            }

            return $escape ? self::plain($values[$match[1]]) : $values[$match[1]];
        }, $text) ?? $text;

        return $missing && ! $keepEmpty ? null : $filled;
    }

    /**
     * Email bodies go through Markdown after HTML is escaped, so tags show as typed. A filled-in value (a
     * name, a title, a reply) also must not become a link or an image: "[text](url)" is broken up.
     */
    private static function plain(string $value): string
    {
        return str_replace('](', '] (', $value);
    }
}
