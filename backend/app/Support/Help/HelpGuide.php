<?php

namespace App\Support\Help;

use App\Models\User;

/**
 * One how-to from resources/help/*.md. A guide is a "## " heading with optional Page, Needs and Also lines under it,
 * then the steps. Needs is a permission key, or "admin" for administrators only.
 * resources/help/es has the same guides in the same order in Spanish, with the button names of the Spanish screens.
 */
final class HelpGuide
{
    private const STOP_WORDS = ['a', 'an', 'and', 'any', 'are', 'at', 'be', 'can', 'could', 'crm', 'did', 'do', 'does', 'for', 'from', 'get', 'go', 'have', 'help', 'how', 'i', 'if', 'in', 'into', 'is', 'it', 'me', 'my', 'need', 'of', 'on', 'or', 'our', 'please', 'set', 'should', 'so', 'some', 'that', 'the', 'their', 'them', 'there', 'they', 'this', 'to', 'up', 'us', 'use', 'want', 'we', 'what', 'when', 'where', 'which', 'who', 'why', 'will', 'with', 'would', 'you', 'your', 's', 't', 'm'];

    private const SPANISH_STOP_WORDS = ['al', 'algo', 'como', 'con', 'cual', 'cuando', 'de', 'debo', 'del', 'desde', 'donde', 'el', 'en', 'es', 'esta', 'estan', 'este', 'esto', 'hago', 'hay', 'la', 'las', 'lo', 'los', 'mas', 'me', 'mi', 'mis', 'necesito', 'o', 'para', 'pero', 'poner', 'pongo', 'por', 'porque', 'puede', 'puedo', 'que', 'quien', 'quiero', 'se', 'si', 'sin', 'sobre', 'son', 'su', 'sus', 'tengo', 'un', 'una', 'unos', 'usted', 'y', 'ya'];

    /** Words nearly every question has. They still break ties. */
    private const COMMON_WORDS = ['add', 'change', 'create', 'customer', 'find', 'make', 'new', 'open', 'page', 'see', 'show', 'work'];

    private const SPANISH_COMMON_WORDS = ['abrir', 'agregar', 'cambiar', 'cliente', 'crear', 'hacer', 'mostrar', 'nuevo', 'pagina', 'trabajo', 'ver'];

    private const ACCENTS = ['á' => 'a', 'é' => 'e', 'í' => 'i', 'ó' => 'o', 'ú' => 'u', 'ü' => 'u', 'ñ' => 'n'];

    /** @var array<string, list<self>> by language */
    private static array $all = [];

    /** @var array<string, array<string, int>> the words of the guides, by language */
    private static array $vocabulary = [];

    private function __construct(
        /** The English title, which names the guide in every language. */
        public readonly string $key,
        public readonly string $title,
        public readonly ?string $page,
        public readonly ?string $needs,
        public readonly string $keywords,
        public readonly string $body,
    ) {}

    /** @return list<self> the guides in a person's language ("en" or "es") */
    public static function all(string $locale = 'en'): array
    {
        if (isset(self::$all[$locale])) {
            return self::$all[$locale];
        }
        $english = $locale === 'en' ? [] : self::all();
        $guides = [];
        foreach (glob(resource_path($locale === 'en' ? 'help/*.md' : 'help/'.$locale.'/*.md')) ?: [] as $file) {
            foreach (array_slice(preg_split('/^## /m', (string) file_get_contents($file)) ?: [], 1) as $section) {
                $lines = explode("\n", $section);
                $title = trim((string) array_shift($lines));
                $meta = [];
                while ($lines !== [] && preg_match('/\A(Page|Needs|Also): (.+)\z/', trim($lines[0]), $match) === 1) {
                    $meta[$match[1]] = trim($match[2]);
                    array_shift($lines);
                }
                $original = $english[count($guides)] ?? null;
                $guides[] = new self($original->key ?? $title, $title, $meta['Page'] ?? null, $meta['Needs'] ?? null, trim(($meta['Also'] ?? '').($original === null ? '' : ' '.$original->title.' '.$original->keywords)), trim(implode("\n", $lines)));
            }
        }

        return self::$all[$locale] = $guides;
    }

    /** The language a question is asked in, by the words only one language has. "Twilio" may be either: then it is $otherwise. */
    public static function languageOf(string $question, string $otherwise): string
    {
        $words = fn (string $text): array => preg_split('/[^\p{L}\p{N}]+/u', strtr(mb_strtolower($text), self::ACCENTS), -1, PREG_SPLIT_NO_EMPTY) ?: [];
        $known = function (string $locale) use ($words): array {
            // Without the button names: the sign-in pages have English ones in every language.
            $texts = array_map(fn (self $guide): string => $guide->title.' '.preg_replace('/\*\*.+?\*\*/', ' ', $guide->body), self::all($locale));

            return array_flip([...$words(implode(' ', $texts)), ...($locale === 'es' ? self::SPANISH_STOP_WORDS : self::STOP_WORDS)]);
        };
        self::$vocabulary = self::$vocabulary ?: ['en' => $known('en'), 'es' => $known('es')];
        $spanish = preg_match('/[¿¡]/u', $question) === 1 ? 2 : 0;
        foreach ($words($question) as $word) {
            $spanish += (int) isset(self::$vocabulary['es'][$word]) - (int) isset(self::$vocabulary['en'][$word]);
        }

        return match (true) {
            $spanish > 0 => 'es',
            $spanish < 0 => 'en',
            default => $otherwise,
        };
    }

    /** The steps with the buttons named as on screens in $locale, for someone who asks in the other language. */
    public function bodyFor(string $locale): string
    {
        $names = [];
        foreach (self::all($locale) as $twin) {
            if ($twin->key === $this->key) {
                preg_match_all('/\*\*.+?\*\*/', $twin->body, $found);
                $names = $found[0];
            }
        }

        return (string) preg_replace_callback('/\*\*.+?\*\*/', function (array $name) use (&$names): string {
            return array_shift($names) ?? $name[0];
        }, $this->body);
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
    public static function search(string $question, string $locale = 'en'): array
    {
        $guides = self::all($locale);
        $words = array_unique(self::words($question, $locale));
        if ($words === []) {
            return [];
        }
        $indexed = array_map(fn (self $guide): array => [
            'title' => self::words($guide->title, $locale), 'keywords' => self::words($guide->keywords, $locale), 'body' => self::words($guide->body, $locale),
        ], $guides);
        $common = self::words(implode(' ', [...self::COMMON_WORDS, ...($locale === 'es' ? self::SPANISH_COMMON_WORDS : [])]), $locale);
        $found = [];
        foreach ($guides as $index => $guide) {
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
    public static function forPage(string $page, string $locale = 'en'): array
    {
        $found = [];
        foreach (self::all($locale) as $guide) {
            if ($guide->page !== null && $guide->page !== '/admin' && $page !== '/admin' && ($page === $guide->page || str_starts_with($page.'/', $guide->page.'/') || str_starts_with($guide->page, $page.'/'))) {
                $found[] = $guide;
            }
        }
        usort($found, fn (self $a, self $b): int => abs(strlen($page) - strlen((string) $a->page)) <=> abs(strlen($page) - strlen((string) $b->page)));

        return $found;
    }

    /** Every guide as one text, the same for everyone with that language so Claude can keep it cached. */
    public static function reference(string $locale = 'en'): string
    {
        return implode("\n\n", array_map(fn (self $guide): string => implode("\n", array_filter([
            '## '.$guide->title,
            $guide->page === null ? null : 'Page: '.$guide->page,
            $guide->needs === null ? null : 'Needs: '.$guide->needs,
            $guide->body,
        ])), self::all($locale)));
    }

    /** @return list<string> the words that carry meaning, without endings such as -s and -ing */
    private static function words(string $text, string $locale = 'en'): array
    {
        $words = preg_split('/[^\p{L}\p{N}]+/u', mb_strtolower($text), -1, PREG_SPLIT_NO_EMPTY) ?: [];
        if ($locale === 'es') {
            return self::spanishWords($words);
        }
        $kept = array_filter($words, fn (string $word): bool => ! in_array($word, self::STOP_WORDS, true));

        return array_values(array_map(function (string $word): string {
            if ($word === 'accounting') {
                return $word; // The books, not a customer's account.
            }
            $stem = mb_strlen($word) > 4 ? (string) preg_replace('/(?:ies|ing|ed|es|s|e|y)\z/u', '', $word) : (string) preg_replace('/(?<=\w\w)s\z/u', '', $word);

            return mb_strlen($stem) > 2 ? $stem : $word;
        }, $kept));
    }

    /**
     * People often leave out accents, and verbs change: "agrego", "agregué" and "agregar" are one word here.
     *
     * @param  list<string>  $words
     * @return list<string>
     */
    private static function spanishWords(array $words): array
    {
        $plain = array_map(fn (string $word): string => strtr($word, self::ACCENTS), $words);
        $kept = array_filter($plain, fn (string $word): bool => ! in_array($word, self::SPANISH_STOP_WORDS, true) && ! in_array($word, self::STOP_WORDS, true));

        return array_values(array_map(function (string $word): string {
            $stem = (string) preg_replace('/(?:aciones|acion|iendo|ando|[ai]d[oa]s?|[aei]r(?:l[oae]s?)?|[aei]n|[oae]s?|s|y)\z/', '', $word);

            return strlen($stem) > 2 ? $stem : $word;
        }, $kept));
    }
}
