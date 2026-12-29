<?php

namespace App\Support\Browser;

use App\Models\User;
use Illuminate\Support\Facades\Cache;

/**
 * What the CRM's pages read, as each person's browser told after opening them (frontend/src/lib/reads.ts). The next time
 * somebody opens such a page, Laravel puts the answers into it, and nothing has to be asked for any more.
 *
 * Only addresses are kept, with the numbers of the record left open: "/leads/{0}/notes". They are asked for with the
 * session of the person who opens the page, so nobody sees anything they could not ask for themselves.
 */
final class PageReads
{
    private const PAGES = 40;

    /** @param  list<string>  $reads  with {0}, {1} … for the numbers in the page's address */
    public static function learn(User $user, string $page, array $reads): void
    {
        $known = array_filter(self::all($user), fn (array $one): bool => $one[0] !== $page);
        if ($reads !== []) {
            array_unshift($known, [$page, $reads]);
        }
        Cache::put(self::key($user), array_slice(array_values($known), 0, self::PAGES), now()->addDays(90));
    }

    /**
     * These took so long that the page came late because of them. From now on it asks for them itself.
     *
     * @param  list<int>  $places  in the list of() gives
     */
    public static function leaveOut(User $user, string $path, array $places): void
    {
        $page = preg_replace('/\d+/', '#', $path);
        foreach (self::all($user) as [$known, $reads]) {
            if ($known === $page) {
                self::learn($user, $page, array_values(array_diff_key($reads, array_flip($places))));
            }
        }
    }

    /** @return list<string> the reads of the page at this address */
    public static function of(User $user, string $path): array
    {
        preg_match_all('/\d+/', $path, $numbers);
        $page = preg_replace('/\d+/', '#', $path);
        foreach (self::all($user) as [$known, $reads]) {
            if ($known === $page) {
                $places = array_map(fn (int $place): string => '{'.$place.'}', array_keys($numbers[0]));

                return str_replace($places, $numbers[0], $reads);
            }
        }

        return [];
    }

    /** @return list<array{string, list<string>}> */
    private static function all(User $user): array
    {
        $known = Cache::get(self::key($user));

        return is_array($known) ? $known : [];
    }

    private static function key(User $user): string
    {
        return 'page-reads:'.$user->id;
    }
}
