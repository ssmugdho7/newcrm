<?php

namespace App\Support;

use App\Enums\SupportTicketStatus;
use App\Enums\UserRole;
use App\Models\CrmNotification;
use App\Models\CustomerFile;
use App\Models\SupportAttachment;
use App\Models\SupportDepartment;
use App\Models\SupportTicket;
use App\Models\User;
use App\Support\Telegram\TelegramAlerts;
use DirectoryTree\ImapEngine\Mailbox;
use DirectoryTree\ImapEngine\MessageInterface;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use RuntimeException;
use Throwable;

/**
 * Turns a department's mailbox into tickets, like the legacy CRM's email piping.
 * - An email from a customer contact with support access opens a ticket in that department.
 * - A reply whose subject carries the ticket number ("[#123]", or the legacy "[Ticket ID: 123]")
 *   is added to that ticket when the sender belongs to the ticket's account, reopening it.
 * - Unknown senders, staff, auto-replies and bounces never create tickets. Unknown senders and
 *   contacts without support access are reported to the department in the bell instead.
 */
class SupportMailIntake
{
    public const BATCH = 25;

    /** Reads unseen mail and returns counts by outcome. Failures are saved on the department. */
    public function fetch(SupportDepartment $department): array
    {
        $counts = [];
        try {
            $this->assertPublicHost((string) $department->imap_host);
            $mailbox = new Mailbox([
                'host' => $department->imap_host,
                'port' => $department->imap_port ?: ($department->imap_encryption === 'ssl' ? 993 : 143),
                'encryption' => $department->imap_encryption === 'none' ? null : ($department->imap_encryption ?: 'ssl'),
                'username' => $department->imap_username,
                'password' => (string) $department->imap_password,
                'timeout' => 20,
            ]);
            $folder = $mailbox->folders()->findOrFail($department->imap_folder ?: 'INBOX');
            $messages = $folder->messages()->unseen()->oldest()->withHeaders()->withBody()->limit(self::BATCH)->get();
            foreach ($messages as $message) {
                $outcome = $this->process($department, $message);
                $counts[$outcome] = ($counts[$outcome] ?? 0) + 1;
                $department->imap_delete_after_import ? $message->delete(true) : $message->markSeen();
            }
            $mailbox->disconnect();
            $department->forceFill(['mail_checked_at' => now(), 'mail_error' => null])->save();
        } catch (Throwable $error) {
            // The message never includes the password; IMAP errors name the host and the server's answer.
            $department->forceFill(['mail_checked_at' => now(), 'mail_error' => Str::limit(class_basename($error).': '.$error->getMessage(), 480)])->save();
        }

        return $counts;
    }

    /** Mail servers live on the internet; refusing private and loopback addresses keeps the setting from probing the server's own network. */
    private function assertPublicHost(string $host): void
    {
        $addresses = filter_var($host, FILTER_VALIDATE_IP) ? [$host] : (gethostbynamel($host) ?: []);
        if ($addresses === []) {
            throw new RuntimeException("The mail host {$host} could not be found.");
        }
        foreach ($addresses as $address) {
            if (! filter_var($address, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE)) {
                throw new RuntimeException("The mail host {$host} points to a private address.");
            }
        }
    }

    /** Handles one email once. Returns ticket, reply, duplicate, ignored, unknown_sender or not_allowed. */
    public function process(SupportDepartment $department, MessageInterface $message): string
    {
        $from = Str::lower(trim((string) $message->from()?->email()));
        $subject = trim((string) $message->subject());
        $hash = hash('sha256', (string) ($message->messageId() ?: $from.'|'.$message->date()?->toIso8601String().'|'.$subject));
        if (DB::table('support_mail_messages')->where('message_hash', $hash)->exists()) {
            return 'duplicate';
        }

        $outcome = $this->route($department, $message, $from, $subject);
        DB::table('support_mail_messages')->insertOrIgnore([
            'support_department_id' => $department->id, 'message_hash' => $hash, 'from_email' => Str::limit($from, 254, ''),
            'subject' => Str::limit($subject, 255, ''), 'outcome' => $outcome[0], 'support_ticket_id' => $outcome[1],
            'created_at' => now(), 'updated_at' => now(),
        ]);

        return $outcome[0];
    }

    /** @return array{0: string, 1: ?int} */
    private function route(SupportDepartment $department, MessageInterface $message, string $from, string $subject): array
    {
        if ($from === '' || $this->automated($message, $from, $department)) {
            return ['ignored', null];
        }
        $sender = User::query()->whereRaw('lower(email) = ?', [$from])->whereNull('disabled_at')->first();
        if ($sender?->isStaff()) {
            return ['ignored', null];
        }
        $number = self::ticketNumber($subject);
        if ($sender === null && $number !== null && ($guest = SupportTicket::query()->whereNull('contact_id')->where('guest_email', $from)->find($number)) !== null) {
            return $this->answer($guest, null, (string) $guest->guest_name, $message);
        }
        if ($sender === null || $sender->role !== UserRole::Customer || $sender->customer_account_id === null) {
            $this->tellDepartment($department, "Email from {$from} wasn't turned into a ticket", 'No customer contact uses that address. Subject: '.Str::limit($subject ?: '(no subject)', 120));

            return ['unknown_sender', null];
        }
        if (! $sender->hasPortalPermission(PortalPermissions::SUPPORT)) {
            $this->tellDepartment($department, "Email from {$sender->name} wasn't turned into a ticket", 'Their portal access doesn\'t include support. Subject: '.Str::limit($subject ?: '(no subject)', 120));

            return ['not_allowed', null];
        }

        // Same rule as the portal: a contact can only answer tickets they can see.
        $ticket = $number === null ? null : SupportTicket::query()->visibleTo($sender)->find($number);
        if ($ticket !== null) {
            return $this->answer($ticket, $sender, $sender->name, $message);
        }
        [$files, $note] = $this->files($message);

        try {
            $text = $this->body($message, false).$note;
            $created = DB::transaction(function () use ($department, $sender, $subject, $text, $files): SupportTicket {
                $created = new SupportTicket([
                    'subject' => Str::limit(preg_replace('/\s+/', ' ', $subject) ?: '(no subject)', 160, ''),
                    'customer_account_id' => $sender->customer_account_id,
                    'contact_id' => $sender->id,
                    'status' => SupportTicketStatus::Open,
                    'priority' => 'normal',
                    'support_department_id' => $department->id,
                ]);
                $created->save();
                $reply = $created->replies()->create(['author_id' => $sender->id, 'from_staff' => false, 'message' => $text]);
                $this->attach($created, $reply->id, $sender, $files);

                return $created;
            });
            CrmNotification::send($this->watchers($department->id), $sender, 'ticket.created',
                "New ticket by email from {$sender->name}: {$created->subject}", Str::limit($text, 200), "/admin/support/{$created->id}");
            TelegramAlerts::notify('ticket_created', "New ticket: {$created->subject}", "From {$sender->name} by email", "/admin/support/{$created->id}");

            return ['ticket', $created->id];
        } catch (Throwable $error) {
            Storage::disk('local')->delete(array_map(fn (array $file): string => 'support-attachments/'.$file['blob_id'], $files));

            throw $error;
        }
    }

    /** The number in "[#214]", "[n.º 214]" or the legacy "[Ticket ID: 214]". */
    private static function ticketNumber(string $subject): ?int
    {
        return preg_match('/\[(?:#|n\.º\s*|Ticket ID:\s*)(\d{1,18})\]/iu', $subject, $match) ? (int) $match[1] : null;
    }

    /**
     * Adds an email to a ticket: to the main one, when this one was merged.
     *
     * @return array{0: string, 1: int}
     */
    private function answer(SupportTicket $ticket, ?User $sender, string $name, MessageInterface $message): array
    {
        $ticket = $ticket->mergedInto ?? $ticket;
        [$files, $note] = $this->files($message);
        $text = $this->body($message, true).$note;
        try {
            DB::transaction(function () use ($ticket, $sender, $text, $files): void {
                $locked = SupportTicket::query()->lockForUpdate()->findOrFail($ticket->id);
                $reply = $locked->replies()->create(['author_id' => $sender?->id, 'from_staff' => false, 'message' => $text]);
                $locked->status = SupportTicketStatus::Open;
                $locked->save();
                $locked->touch();
                $this->attach($locked, $reply->id, $sender, $files);
            });
        } catch (Throwable $error) {
            Storage::disk('local')->delete(array_map(fn (array $file): string => 'support-attachments/'.$file['blob_id'], $files));

            throw $error;
        }
        $staff = $ticket->activeAssigneeIds() ?: $this->watchers($ticket->support_department_id);
        CrmNotification::send($staff, $sender, 'ticket.reply', "{$name} replied to {$ticket->subject} by email", Str::limit($text, 200), "/admin/support/{$ticket->id}");

        return ['reply', $ticket->id];
    }

    /** Auto-replies, bounces, mailing lists and our own outgoing mail. */
    private function automated(MessageInterface $message, string $from, SupportDepartment $department): bool
    {
        $header = fn (string $name): string => Str::lower(trim((string) $message->header($name)?->getValue()));
        $auto = $header('auto-submitted');

        return ($auto !== '' && $auto !== 'no')
            || in_array($header('precedence'), ['bulk', 'junk', 'list', 'auto_reply'], true)
            || $header('x-autoreply') !== '' || $header('x-autorespond') !== '' || $header('list-id') !== ''
            || Str::startsWith($from, ['mailer-daemon@', 'postmaster@', 'noreply@', 'no-reply@', 'donotreply@'])
            || in_array($from, array_filter([Str::lower((string) config('mail.from.address')), Str::lower((string) $department->email), Str::lower((string) $department->imap_username)]), true);
    }

    /** Plain text of the email; for replies, without the quoted earlier messages. */
    private function body(MessageInterface $message, bool $reply): string
    {
        $text = (string) $message->text();
        if (trim($text) === '' && filled($message->html())) {
            $html = preg_replace(['/<(script|style)\b[^>]*>.*?<\/\1>/is', '/<br\s*\/?>/i', '/<\/(p|div|li|tr|h\d)>/i'], ['', "\n", "\n"], (string) $message->html());
            $text = html_entity_decode(strip_tags((string) $html), ENT_QUOTES | ENT_HTML5, 'UTF-8');
        }
        $text = str_replace(["\r\n", "\r"], "\n", $text);
        if ($reply) {
            $lines = [];
            foreach (explode("\n", $text) as $line) {
                if (preg_match('/^\s*(On .{4,200} wrote:|-{2,}\s*Original Message\s*-{2,}|From:\s.+|Sent from my )/i', $line)) {
                    break;
                }
                if (! str_starts_with(ltrim($line), '>')) {
                    $lines[] = $line;
                }
            }
            $text = implode("\n", $lines);
        }
        $text = trim(preg_replace("/\n{3,}/", "\n\n", $text) ?? '');

        return Str::limit($text !== '' ? $text : '(The email had no text.)', 10000, '');
    }

    /**
     * Saves up to five attachments of the usual support types and sizes; the rest are named in the
     * reply so nothing goes missing silently.
     *
     * @return array{0: list<array{name: string, blob_id: string, size: int}>, 1: string}
     */
    private function files(MessageInterface $message): array
    {
        $stored = [];
        $skipped = [];
        foreach ($message->attachments() as $attachment) {
            if ($attachment->contentDisposition() === 'inline' && $attachment->contentId() !== null) {
                continue;
            }
            $name = Str::limit(trim(preg_replace('/[\p{Cc}\/\\\\]+/u', '-', (string) $attachment->filename()) ?? ''), 180, '');
            $name = $name !== '' && $name !== '.' && $name !== '..' ? $name : 'Attachment';
            $contents = $attachment->contents();
            $extension = Str::lower(pathinfo($name, PATHINFO_EXTENSION));
            if (count($stored) >= SupportAttachment::MAX_FILES || ! in_array($extension, CustomerFile::TYPES, true) || strlen($contents) > CustomerFile::MAX_KB * 1024) {
                $skipped[] = Str::limit($name, 80);

                continue;
            }
            $blob = (string) Str::uuid();
            if (Storage::disk('local')->put('support-attachments/'.$blob, $contents)) {
                $stored[] = ['name' => $name, 'blob_id' => $blob, 'size' => strlen($contents)];
            }
        }

        $skipped = array_slice($skipped, 0, 10);

        return [$stored, $skipped === [] ? '' : "\n\n(Not attached: ".implode(', ', $skipped).'. Only '.SupportAttachment::MAX_FILES.' files of the usual types, up to '.(CustomerFile::MAX_KB / 1024).' MB each, are kept.)'];
    }

    /** @param list<array{name: string, blob_id: string, size: int}> $files */
    private function attach(SupportTicket $ticket, int $replyId, ?User $sender, array $files): void
    {
        foreach ($files as $file) {
            SupportAttachment::create($file + ['support_ticket_id' => $ticket->id, 'support_reply_id' => $replyId, 'uploaded_by' => $sender?->id]);
        }
    }

    /** @return list<int> */
    private function watchers(?int $departmentId): array
    {
        $members = $departmentId === null ? collect() : User::query()
            ->whereIn('role', [UserRole::Admin->value, UserRole::Staff->value])->whereNull('disabled_at')
            ->whereIn('id', DB::table('support_department_user')->where('support_department_id', $departmentId)->select('user_id'))
            ->pluck('id');

        return CustomerMail::supportManagers()->pluck('id')->merge($members)->map(fn ($id) => (int) $id)->unique()->values()->all();
    }

    private function tellDepartment(SupportDepartment $department, string $title, string $body): void
    {
        CrmNotification::send($this->watchers($department->id), null, 'ticket.mail_rejected', Str::limit($title, 190), $body, '/admin/support/departments');
    }
}
