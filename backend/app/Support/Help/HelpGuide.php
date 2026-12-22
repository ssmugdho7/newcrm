<?php

namespace App\Support\Help;

use App\Models\User;

/**
 * One how-to from resources/help/*.md. A guide is a "## " heading with optional Page, Needs and Also lines under it,
 * then the steps. Needs is a permission key, or "admin" for administrators only.
 */
final class HelpGuide
{
    private const STOP_WORDS = ['a', 'an', 'and', 'any', 'are', 'at', 'be', 'can', 'could', 'crm', 'did', 'do', 'does', 'for', 'from', 'get', 'go', 'have', 'help', 'how', 'i', 'if', 'in', 'into', 'is', 'it', 'me', 'my', 'need', 'of', 'on', 'or', 'our', 'please', 'set', 'should', 'so', 'some', 'that', 'the', 'their', 'them', 'there', 'they', 'this', 'to', 'up', 'us', 'use', 'want', 'we', 'what', 'when', 'where', 'which', 'who', 'why', 'will', 'with', 'would', 'you', 'your', 's', 't', 'm'];

    /** Words nearly every question has. They still break ties. */
    private const COMMON_WORDS = ['add', 'change', 'create', 'customer', 'find', 'make', 'new', 'open', 'page', 'see', 'show', 'work'];

    /** @var list<self>|null */
    private static ?array $all = null;

    private function __construct(
        public readonly string $title,
        public readonly ?string $page,
        public readonly ?string $needs,
        public readonly string $keywords,
        public readonly string $body,
    ) {}

    /** @return list<self> */
    public static function all(): array
    {
        if (self::$all !== null) {
            return self::$all;
        }
        $guides = [];
        foreach (glob(resource_path('help/*.md')) ?: [] as $file) {
            foreach (array_slice(preg_split('/^## /m', (string) file_get_contents($file)) ?: [], 1) as $section) {
                $lines = explode("\n", $section);
                $title = trim((string) array_shift($lines));
                $meta = [];
                while ($lines !== [] && preg_match('/\A(Page|Needs|Also): (.+)\z/', trim($lines[0]), $match) === 1) {
                    $meta[$match[1]] = trim($match[2]);
                    array_shift($lines);
                }
                $guides[] = new self($title, $meta['Page'] ?? null, $meta['Needs'] ?? null, $meta['Also'] ?? '', trim(implode("\n", $lines)));
            }
        }

        return self::$all = $guides;
    }

    public function allowedFor(User $user): bool
    {
        return match ($this->needs) {
            null => true,
            'admin' => $user->isAdmin(),
            default => $user->hasPermission($this->needs),
        };
    }

    /**
     * Guides that match a question's words, best first. Rare words count more than common ones.
     *
     * @return list<array{guide: self, score: float}>
     */
    public static function search(string $question): array
    {
        $words = array_unique(self::words($question));
        if ($words === []) {
            return [];
        }
        $indexed = array_map(fn (self $guide): array => [
            'title' => self::words($guide->title), 'keywords' => self::words($guide->keywords), 'body' => self::words($guide->body),
        ], self::all());
        $common = self::words(implode(' ', self::COMMON_WORDS));
        $found = [];
        foreach (self::all() as $index => $guide) {
            $score = 0.0;
            foreach ($words as $word) {
                $weight = match (true) {
                    in_array($word, $indexed[$index]['title'], true) => 4,
                    in_array($word, $indexed[$index]['keywords'], true) => 3,
                    in_array($word, $indexed[$index]['body'], true) => 1,
                    default => 0,
                };
                if ($weight > 0) {
                    $known = count(array_filter($indexed, fn (array $entry): bool => in_array($word, $entry['title'], true) || in_array($word, $entry['keywords'], true) || in_array($word, $entry['body'], true)));
                    $score += $weight * log(1 + count($indexed) / $known) * (in_array($word, $common, true) ? 0.4 : 1);
                }
            }
            // A short title that the question covers completely beats a long one that shares a word.
            $title = array_unique($indexed[$index]['title']);
            $score *= 1 + 0.5 * (count(array_intersect($title, $words)) / max(1, count($title)));
            if ($score > 0) {
                $found[] = ['guide' => $guide, 'score' => $score / (count(array_diff($words, $common)) + 0.4 * count(array_intersect($words, $common)))];
            }
        }
        usort($found, fn (array $a, array $b): int => $b['score'] <=> $a['score']);

        return $found;
    }

    /** @return list<self> guides about the page someone is on, the closest page first */
    public static function forPage(string $page): array
    {
        $found = [];
        foreach (self::all() as $guide) {
            if ($guide->page !== null && $guide->page !== '/admin' && $page !== '/admin' && ($page === $guide->page || str_starts_with($page.'/', $guide->page.'/') || str_starts_with($guide->page, $page.'/'))) {
                $found[] = $guide;
            }
        }
        usort($found, fn (self $a, self $b): int => abs(strlen($page) - strlen((string) $a->page)) <=> abs(strlen($page) - strlen((string) $b->page)));

        return $found;
    }

    /** Every guide as one text, the same for everyone so Claude can keep it cached. */
    public static function reference(): string
    {
        return implode("\n\n", array_map(fn (self $guide): string => implode("\n", array_filter([
            '## '.$guide->title,
            $guide->page === null ? null : 'Page: '.$guide->page,
            $guide->needs === null ? null : 'Needs: '.$guide->needs,
            $guide->body,
        ])), self::all()));
    }

    /** @return list<string> the words that carry meaning, without endings such as -s and -ing */
    private static function words(string $text): array
    {
        $words = preg_split('/[^\p{L}\p{N}]+/u', mb_strtolower($text), -1, PREG_SPLIT_NO_EMPTY) ?: [];
        $kept = array_filter($words, fn (string $word): bool => ! in_array($word, self::STOP_WORDS, true));

        return array_values(array_map(function (string $word): string {
            if ($word === 'accounting') {
                return $word; // The books, not a customer's account.
            }
            $stem = mb_strlen($word) > 4 ? (string) preg_replace('/(?:ies|ing|ed|es|s|e|y)\z/u', '', $word) : (string) preg_replace('/(?<=\w\w)s\z/u', '', $word);

            return mb_strlen($stem) > 2 ? $stem : $word;
        }, $kept));
    }
}
