<?php

namespace App\Support;

/**
 * Spanish for sentences the CRM writes and keeps in English: alerts, history lines and error messages. The
 * wording is in lang/es/phrases.php. Translating when somebody reads (not when it is written) means one stored
 * line serves both languages, and lines from before Spanish existed are covered too.
 */
final class Phrases
{
    private const MONTHS = ['Jan' => 'ene', 'Feb' => 'feb', 'Mar' => 'mar', 'Apr' => 'abr', 'May' => 'may', 'Jun' => 'jun',
        'Jul' => 'jul', 'Aug' => 'ago', 'Sep' => 'sep', 'Oct' => 'oct', 'Nov' => 'nov', 'Dec' => 'dic'];

    private const DAYS = ['Mon' => 'lun', 'Tue' => 'mar', 'Wed' => 'mié', 'Thu' => 'jue', 'Fri' => 'vie', 'Sat' => 'sáb', 'Sun' => 'dom'];

    /** "Jan 5, 2027", "Tue, Jan 5 at 3:00 PM" or "Tue, Jan 5 3:00 PM", the ways the CRM writes a date in a sentence. */
    private const WHEN = '(?:(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun), )?(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{1,2}(?:, \d{4})?(?:(?: at)? \d{1,2}:\d\d [AP]M)?';

    /** @var array<string, array{exact: array<string, string>, patterns: list<array{string, list<string>, string}>}> */
    private static array $lists = [];

    /** An error message or the answer to a check. */
    public static function error(?string $text, ?string $locale = null): ?string
    {
        return self::say('errors', $text, $locale);
    }

    /** The headline of an alert. */
    public static function alert(?string $text, ?string $locale = null): ?string
    {
        return self::say('alerts', $text, $locale);
    }

    /** The line under an alert's headline. Often something a person wrote, which stays as it is. */
    public static function detail(?string $text, ?string $locale = null): ?string
    {
        return self::say('details', $text, $locale);
    }

    /** A line in the history of a record or project, or who did it ("Automatic"). */
    public static function history(?string $text, ?string $locale = null): ?string
    {
        return self::say('history', $text, $locale);
    }

    /**
     * What an automatic accounting entry or a statement line says ("Payment for invoice INV-000012"). Entries
     * people wrote themselves are never changed, so pass $written for those.
     */
    public static function book(?string $text, bool $written = false, ?string $locale = null): ?string
    {
        return $written ? $text : self::say('books', $text, $locale);
    }

    public static function label(?string $text, ?string $locale = null): ?string
    {
        return self::say('labels', $text, $locale);
    }

    private static function say(string $list, ?string $text, ?string $locale): ?string
    {
        if ($text === null || $text === '' || ($locale ?? app()->getLocale()) !== 'es') {
            return $text;
        }
        ['exact' => $exact, 'patterns' => $patterns] = self::$lists[$list] ??= self::compile($list);
        if (isset($exact[$text])) {
            return $exact[$text];
        }
        foreach ($patterns as [$regex, $names, $spanish]) {
            if (preg_match($regex, $text, $found) !== 1) {
                continue;
            }
            $values = [];
            foreach ($names as $index => $name) {
                $values['{'.$name.'}'] = self::value(rtrim($name, '0123456789'), $found[$index + 1]);
            }

            return strtr($spanish, $values);
        }

        return $text;
    }

    private static function value(string $kind, string $value): string
    {
        return match ($kind) {
            'label', 'word' => (string) self::label($value, 'es'),
            'kind' => (string) self::say('kinds', $value, 'es'),
            'message' => (string) self::error($value, 'es'),
            'when' => self::when($value),
            default => $value,
        };
    }

    /** "Tue, Jan 5 at 3:00 PM" becomes "mar, 5 ene a las 3:00 PM". */
    private static function when(string $value): string
    {
        return (string) preg_replace_callback('/\A(?:(\w{3}), )?(\w{3}) (\d{1,2})(?:, (\d{4}))?(?:(?: at)? (\d{1,2}:\d\d [AP]M))?\z/', function (array $part): string {
            return (($part[1] ?? '') !== '' ? self::DAYS[$part[1]].', ' : '').$part[3].' '.self::MONTHS[$part[2]]
                .(($part[4] ?? '') !== '' ? ' '.$part[4] : '')
                .(isset($part[5]) ? (str_starts_with($part[5], '1:') ? ' a la ' : ' a las ').$part[5] : '');
        }, $value);
    }

    /** @return array{exact: array<string, string>, patterns: list<array{string, list<string>, string}>} */
    private static function compile(string $list): array
    {
        $exact = [];
        $patterns = [];
        foreach (self::wording()[$list] as $english => $spanish) {
            preg_match_all('/\{(\w+)\}/', $english, $found);
            // {button} is part of a message about the {button} field, not a blank to fill.
            $names = array_values(array_diff($found[1], ['button']));
            if ($names === []) {
                $exact[$english] = $spanish;

                continue;
            }
            $regex = preg_replace_callback('/\\\\\{(\w+)\\\\\}/', fn (array $match): string => $match[1] === 'button' ? $match[0]
                : '('.self::shape(rtrim($match[1], '0123456789')).')', preg_quote($english, '/'));
            $patterns[] = ['/\A'.$regex.'\z/su', $names, $spanish, strlen((string) preg_replace('/\{\w+\}/', '', $english))];
        }
        // The most specific sentence first: "{record} was cancelled by the customer" before "{record} was cancelled".
        usort($patterns, fn (array $a, array $b): int => $b[3] <=> $a[3]);

        return ['exact' => $exact, 'patterns' => array_map(fn (array $pattern): array => array_slice($pattern, 0, 3), $patterns)];
    }

    private static function shape(string $kind): string
    {
        return match ($kind) {
            'label' => implode('|', array_map(fn (string $word): string => preg_quote($word, '/'), array_keys(self::wording()['labels']))),
            'kind' => implode('|', array_keys(self::wording()['kinds'])),
            'when' => self::WHEN,
            'count' => '\d+',
            default => '.+?',
        };
    }

    /** @return array<string, array<string, string>> */
    public static function wording(): array
    {
        static $wording = null;

        return $wording ??= require lang_path('es/phrases.php');
    }
}
