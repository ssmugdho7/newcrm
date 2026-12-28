<?php

namespace App\Support\Legacy;

use App\Models\ContentImage;
use App\Models\MediaFile;
use Closure;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

/**
 * Moves imported text off the old CRM's address, so nothing breaks when the old CRM is turned off.
 * It runs after the import, over the new CRM's own copies of imported text, and is safe to repeat:
 *
 * - An image the old CRM served from uploads/ or media/ is copied into the new CRM as a content image
 *   (/content-images/{hash}), which also works on public contract pages and PDFs.
 * - Any other old file (a link, or an address typed into chat or a note) goes into the "Old CRM files"
 *   team folder of the media library, and the address becomes that file's staff link.
 * - A link to an old page becomes the same record's page in the new CRM, or the new CRM's start page.
 * - A merge field the old editor prefixed with its own address ({url_logo}) becomes the bare field.
 * - A file that exists nowhere is dropped: an image is removed (its alt text stays), a link keeps its
 *   words, and a typed address keeps the file's name. Each one is listed as a warning.
 */
final class OldLinks
{
    /** Where imported text lives: table, column and format (html, text, json, or agreement = its content_format). */
    public const PLACES = [
        ['agreement_templates', 'content', 'agreement'],
        ['agreements', 'content', 'agreement'],
        ['announcements', 'message', 'html'],
        ['knowledge_base_articles', 'body', 'html'],
        ['training_articles', 'body', 'html'],
        ['chat_messages', 'body', 'text'],
        ['support_predefined_replies', 'message', 'text'],
        ['sales_items', 'long_description', 'text'],
        ['sales_documents', 'notes', 'text'],
        ['sales_documents', 'items', 'json'],
        ['tasks', 'description', 'text'],
        ['task_comments', 'body', 'text'],
        ['task_checklist_items', 'body', 'text'],
        ['vendors', 'website', 'text'],
        ['vendors', 'notes', 'text'],
        ['projects', 'summary', 'text'],
        ['record_notes', 'body', 'text'],
        ['record_notes', 'body_html', 'html'],
        ['staff_links', 'url', 'text'],
        ['staff_links', 'notes', 'text'],
    ];

    /** Old files bigger than this stay behind: the media library takes uploads up to this size. */
    public const MEDIA_MAX_BYTES = 15 * 1024 * 1024;

    public const FOLDER = 'Old CRM files';

    /** Old record pages => [legacy import source, new CRM page]. */
    private const PAGES = [
        '~^(invoice|estimate)/(\d+)/([A-Za-z0-9]+)$~' => 'document',
        '~^(proposal|contract)/(\d+)/([A-Za-z0-9]+)$~' => 'agreement',
        '~^admin/contracts/contract/(\d+)$~' => ['contracts', '/admin/agreements/'],
        '~^admin/proposals/(?:proposal|list_proposals)/(\d+)$~' => ['proposals', '/admin/agreements/'],
        '~^admin/leads/(?:index|lead)/(\d+)$~' => ['leads', '/admin/leads/'],
        '~^admin/projects/view/(\d+)$~' => ['projects', '/admin/projects/'],
        '~^admin/clients/client/(\d+)$~' => ['clients', '/admin/customers/'],
        '~^admin/tasks/view/(\d+)$~' => ['tasks', '/admin/tasks/'],
        '~^admin/invoices/(?:invoice|list_invoices)/(\d+)$~' => ['invoices', '/admin/sales/'],
        '~^admin/estimates/(?:estimate|list_estimates)/(\d+)$~' => ['estimates', '/admin/sales/'],
        '~^admin/tickets/ticket/(\d+)$~' => ['tickets', '/admin/support/'],
    ];

    private string $host;

    private string $pattern;

    private string $hostPrefix;

    private string $frontend;

    private ?int $folder = null;

    /** @var array<string, int> */
    public array $counts = ['rows checked' => 0, 'rows changed' => 0, 'images copied' => 0, 'files copied' => 0, 'pages relinked' => 0, 'dropped' => 0];

    /** @var list<string> */
    public array $warnings = [];

    private string $where = '';

    /**
     * @param  Closure(string, int): ?int  $target  legacy source and id => new id
     * @param  Closure(): int  $owner  who owns the media library folder
     */
    public function __construct(
        string $host,
        private ?string $uploads,
        private ?string $media,
        private bool $dryRun,
        private Closure $target,
        private Closure $owner,
    ) {
        $this->host = strtolower(trim((string) preg_replace('~^(?:https?:)?//~i', '', trim($host)), '/'));
        $quoted = preg_quote($this->host, '~');
        $this->hostPrefix = '~^(?:https?:)?(?://)?(?:www\.)?'.$quoted.'(?::\d+)?~i';
        // The old address, not part of a longer host name or an email address.
        $this->pattern = '~(?<![\w.@/-])(?:https?:)?(?://)?(?:www\.)?'.$quoted.'(?![\w.-]*\w)(?::\d+)?(?:[/?#][^\s"\'<>]*)?~i';
        $this->frontend = rtrim((string) config('crm.frontend_url'), '/');
    }

    public function run(): void
    {
        $like = '%'.$this->host.'%';
        foreach (self::PLACES as [$table, $column, $format]) {
            if (! Schema::hasTable($table) || ! Schema::hasColumn($table, $column)) {
                continue;
            }
            $columns = $format === 'agreement' ? ['id', $column, 'content_format'] : ['id', $column];
            foreach (DB::table($table)->where($column, 'like', $like)->orderBy('id')->get($columns) as $row) {
                $this->counts['rows checked']++;
                $this->where = Str::singular(str_replace('_', ' ', $table))." #{$row->id}";
                $value = (string) $row->{$column};
                $new = match ($format) {
                    'html' => $this->html($value),
                    'json' => $this->json($value),
                    'agreement' => ($row->content_format ?? 'text') === 'html' ? $this->html($value) : $this->text($value),
                    default => $this->text($value),
                };
                if ($new !== $value) {
                    $this->counts['rows changed']++;
                    DB::table($table)->where('id', $row->id)->update([$column => $new]);
                }
            }
        }
    }

    // ----- Formats --------------------------------------------------------------------------

    private function html(string $html): string
    {
        $html = (string) preg_replace_callback('~<img\b[^>]*>~i', function (array $tag): string {
            if (! preg_match('~\bsrc\s*=\s*(["\'])(.*?)\1~is', $tag[0], $src, PREG_OFFSET_CAPTURE)) {
                return $tag[0];
            }
            $url = html_entity_decode(trim($src[2][0]), ENT_QUOTES | ENT_HTML5);
            if (! $this->isOld($url)) {
                return $tag[0];
            }
            $result = $this->resolve($url, 'image');
            if (isset($result['url'])) {
                return substr_replace($tag[0], e($result['url']), $src[2][1], strlen($src[2][0]));
            }
            preg_match('~\balt\s*=\s*(["\'])(.*?)\1~is', $tag[0], $alt);

            return e(html_entity_decode($alt[2] ?? '', ENT_QUOTES | ENT_HTML5));
        }, $html);

        $html = (string) preg_replace_callback('~<a\b([^>]*)>(.*?)</a>~is', function (array $anchor): string {
            if (! preg_match('~\bhref\s*=\s*(["\'])(.*?)\1~is', $anchor[1], $href, PREG_OFFSET_CAPTURE)) {
                return $anchor[0];
            }
            $url = html_entity_decode(trim($href[2][0]), ENT_QUOTES | ENT_HTML5);
            if (! $this->isOld($url)) {
                return $anchor[0];
            }
            $result = $this->resolve($url, 'link');
            if (! isset($result['url'])) {
                return $anchor[2];
            }
            $attributes = substr_replace($anchor[1], e($result['url']), $href[2][1], strlen($href[2][0]));

            return '<a'.$attributes.'>'.$anchor[2].'</a>';
        }, $html);

        // Whatever is left is the address written out as words (or in an attribute such as a title).
        return (string) preg_replace_callback($this->pattern, function (array $match): string {
            [$url, $tail] = $this->trimTail(html_entity_decode($match[0], ENT_QUOTES | ENT_HTML5));
            $result = $this->resolve($url, 'text');

            return e($result['url'] ?? $result['text'] ?? '').e($tail);
        }, $html);
    }

    private function json(string $json): string
    {
        $value = json_decode($json, true);
        if (! is_array($value)) {
            return $json;
        }
        $changed = false;
        array_walk_recursive($value, function (mixed &$item) use (&$changed): void {
            if (is_string($item) && preg_match($this->pattern, $item) === 1) {
                $new = $this->text($item);
                $changed = $changed || $new !== $item;
                $item = $new;
            }
        });

        return $changed ? (string) json_encode($value) : $json;
    }

    /** Plain text: each address is replaced where it stands. */
    private function text(string $text): string
    {
        if (! preg_match_all($this->pattern, $text, $matches, PREG_OFFSET_CAPTURE)) {
            return $text;
        }
        foreach (array_reverse($matches[0]) as [$found, $offset]) {
            [$url, $tail] = $this->trimTail($found);
            // A typed path with spaces in it ("media/Company Files/a b.png"): take in the words that
            // follow on the same line while that finds the file.
            if ($this->fileLike($url) && $this->file($url) === null) {
                $line = preg_split('/\R/', substr($text, $offset + strlen($url)), 2)[0];
                $words = explode(' ', $line);
                $candidate = $url.array_shift($words);
                foreach (array_slice($words, 0, 8) as $word) {
                    $candidate .= ' '.$word;
                    [$trimmed, $punctuation] = $this->trimTail($candidate);
                    if ($this->file($trimmed) !== null) {
                        $url = $trimmed;
                        $tail = $punctuation;

                        break;
                    }
                }
            }
            $result = $this->resolve($url, 'text');
            $text = substr_replace($text, ($result['url'] ?? $result['text'] ?? '').$tail, $offset, strlen($url) + strlen($tail));
        }

        return $text;
    }

    /** @return array{0: string, 1: string} the address and the punctuation that followed it */
    private function trimTail(string $url): array
    {
        preg_match('~^(.*?)([.,;:!?)\]]*)$~s', $url, $match);

        return [$match[1], $match[2]];
    }

    /** Whether a whole attribute value (which may hold spaces) is an address on the old CRM. */
    private function isOld(string $url): bool
    {
        return preg_match(substr($this->hostPrefix, 0, -2).'(?=[/?#]|$)~i', $url) === 1;
    }

    // ----- One address --------------------------------------------------------------------

    /**
     * @param  'image'|'link'|'text'  $as
     * @return array{url?: string, text?: string}
     */
    private function resolve(string $url, string $as): array
    {
        $rest = (string) preg_replace($this->hostPrefix, '', $url);
        $fragment = (string) (parse_url('http://x'.$rest, PHP_URL_FRAGMENT) ?? '');
        $path = rawurldecode((string) (parse_url('http://x'.(str_starts_with($rest, '/') ? $rest : '/'.$rest), PHP_URL_PATH) ?? ''));
        $path = trim((string) preg_replace('~/+~', '/', $path), '/');
        $last = basename($path);

        // A merge field the old editor turned into an address.
        if (preg_match('~^\{[a-z0-9_]+\}$~i', $last) === 1 || preg_match('~^admin/tickets/(link_to_[a-z_]+)$~', $path) === 1) {
            if ($as === 'image') {
                return $this->drop("an image whose address was the merge field {$last}");
            }

            return $as === 'link' ? ['url' => $last] : ['text' => $last];
        }

        if ($this->fileLike($path)) {
            return $this->oldFile($path, $as);
        }

        if ($as === 'image') {
            return $this->drop("an image at {$path} on the old CRM");
        }
        $this->counts['pages relinked']++;

        return ['url' => $this->frontend.$this->page($path, $fragment)];
    }

    private function fileLike(string $url): bool
    {
        $path = trim((string) preg_replace('~/+~', '/', (string) preg_replace($this->hostPrefix, '', rawurldecode($url))), '/');

        return preg_match('~^(uploads|media|modules/prchat/uploads)/~', $path) === 1;
    }

    /** The file in the uploads or media copy for an old address, when it is there. */
    private function file(string $url): ?string
    {
        $path = trim((string) preg_replace('~/+~', '/', (string) preg_replace($this->hostPrefix, '', $url)), '/');
        $path = rawurldecode((string) (parse_url('http://x/'.$path, PHP_URL_PATH) ?? ''));
        $path = trim($path, '/');
        if (str_contains($path, '..')) {
            return null;
        }
        $candidate = match (true) {
            str_starts_with($path, 'modules/prchat/uploads/') => $this->uploads === null ? null : rtrim($this->uploads, '/').'/prchat/'.substr($path, 23),
            str_starts_with($path, 'uploads/') => $this->uploads === null ? null : rtrim($this->uploads, '/').'/'.substr($path, 8),
            str_starts_with($path, 'media/') => $this->media === null ? null : rtrim($this->media, '/').'/'.substr($path, 6),
            default => null,
        };

        return $candidate !== null && is_file($candidate) && is_readable($candidate) ? $candidate : null;
    }

    /** @return array{url?: string, text?: string} */
    private function oldFile(string $path, string $as): array
    {
        $file = $this->file($path);
        $name = basename($path);
        if ($file === null) {
            $copy = str_starts_with($path, 'media/') ? ($this->media === null ? ' (no --media copy was given)' : '') : ($this->uploads === null ? ' (no --uploads copy was given)' : '');

            return $as === 'text' ? $this->drop("{$path} was not found{$copy}", ['text' => $name]) : $this->drop("{$path} was not found{$copy}");
        }
        $size = (int) filesize($file);
        $mime = (string) (mime_content_type($file) ?: 'application/octet-stream');
        $key = sha1($path);

        if ($as === 'image') {
            if (! in_array($mime, ContentImage::TYPES, true) || $size > ContentImage::MAX_BYTES) {
                return $this->drop("{$path} isn't a JPEG, PNG, GIF or WebP image under 5 MB");
            }
            $hash = DB::table('content_images')->where('source_key', $key)->value('hash');
            if ($hash === null) {
                $hash = Str::random(40);
                $this->counts['images copied']++;
                if (! $this->dryRun) {
                    $this->store($file, 'content-images/'.$hash);
                    DB::table('content_images')->insert(['hash' => $hash, 'mime' => $mime, 'size' => $size, 'source_key' => $key, 'created_at' => now()]);
                }
            }

            return ['url' => '/content-images/'.$hash];
        }

        if ($size > self::MEDIA_MAX_BYTES) {
            $this->warnings[] = "{$this->where}: {$path} is ".round($size / 1048576).' MB, too big for the media library. Put it somewhere else (a video site or shared drive) and link it here by hand.';
            $this->counts['dropped']++;

            return $as === 'text' ? ['text' => $name] : [];
        }
        $id = DB::table('media_files')->where('source_key', $key)->value('id');
        if ($id === null) {
            $this->counts['files copied']++;
            if ($this->dryRun) {
                $id = 0;
            } else {
                $blob = (string) Str::uuid();
                $this->store($file, 'media/'.$blob);
                $id = DB::table('media_files')->insertGetId([
                    'folder_id' => $this->folder(), 'name' => Str::limit($name, 180, ''), 'blob_id' => $blob, 'mime' => Str::limit($mime, 100, ''),
                    'size' => $size, 'public_key' => Str::random(40), 'uploaded_by' => ($this->owner)(), 'source_key' => $key,
                    'created_at' => now(), 'updated_at' => now(),
                ]);
            }
        }

        return ['url' => $this->frontend.'/media-file/'.$id.(in_array($mime, MediaFile::INLINE_TYPES, true) ? '?inline=1' : '')];
    }

    private function page(string $path, string $fragment): string
    {
        if ($path === 'admin/proposals' && ctype_digit($fragment)) {
            $path = 'admin/proposals/proposal/'.$fragment;
        }
        foreach (self::PAGES as $pattern => $page) {
            if (preg_match($pattern, $path, $match) !== 1) {
                continue;
            }
            if ($page === 'document' || $page === 'agreement') {
                $source = $match[1] === 'proposal' ? 'proposals' : $match[1].'s';
                $id = ($this->target)($source, (int) $match[2]);
                $hash = $id === null ? null : DB::table($page === 'document' ? 'sales_documents' : 'agreements')->where('id', $id)->value('public_hash');
                if ($id !== null && is_string($hash) && $hash !== '') {
                    return '/'.$match[1].'/'.$id.'/'.$hash;
                }

                break;
            }
            $id = ($this->target)($page[0], (int) $match[1]);
            if ($id !== null) {
                return $page[1].$id;
            }

            break;
        }

        return match (true) {
            $path === 'knowledge-base' || str_starts_with($path, 'knowledge-base/') => '/knowledge-base',
            $path === 'admin' || str_starts_with($path, 'admin/') => '/admin',
            default => '/',
        };
    }

    /**
     * @param  array{url?: string, text?: string}  $keep
     * @return array{url?: string, text?: string}
     */
    private function drop(string $what, array $keep = []): array
    {
        $this->counts['dropped']++;
        $this->warnings[] = "{$this->where}: {$what}; removed the old address.";

        return $keep;
    }

    private function folder(): int
    {
        return $this->folder ??= DB::table('media_folders')->whereNull('parent_id')->where('name', self::FOLDER)->value('id')
            ?? DB::table('media_folders')->insertGetId(['parent_id' => null, 'name' => self::FOLDER, 'visibility' => 'team',
                'owner_id' => ($this->owner)(), 'created_at' => now(), 'updated_at' => now()]);
    }

    private function store(string $file, string $to): void
    {
        $stream = fopen($file, 'rb');
        Storage::disk('local')->writeStream($to, $stream);
        is_resource($stream) && fclose($stream);
    }
}
