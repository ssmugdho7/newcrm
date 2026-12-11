<?php

namespace App\Support;

use App\Models\Project;
use App\Models\Task;
use Carbon\CarbonImmutable;
use Illuminate\Support\Str;

/**
 * Turns a project's scope of work into a day-by-day schedule (legacy sc_admin_fixes scope converter).
 *
 * Each "Day N: title" or "Step N - title" line starts an entry; the lines under it are its details.
 * Text before the first heading is ignored, and N is the day offset from the project start (Day 1 = start).
 */
class ProjectScope
{
    public const MAX_DAY = 366;

    public const MAX_ENTRIES = 100;

    private const HEADING = '/^(Day|Step)\s*(\d+)\s*[:\x{2013}\x{2014}-]\s*(.+)$/iu';

    /** The text the schedule is read from: the scope of work, or the summary when there is none. */
    public static function source(Project $project): array
    {
        if (filled(trim((string) $project->scope_of_work))) {
            return ['scope_of_work', (string) $project->scope_of_work];
        }

        return ['summary', (string) $project->summary];
    }

    /** Plain text with one line per paragraph, list item or line break. */
    public static function text(?string $html): string
    {
        $text = preg_replace('/<\/(p|div|li|h[1-6])>|<br\s*\/?>/i', "\n", (string) $html) ?? '';
        $text = html_entity_decode(strip_tags($text), ENT_QUOTES | ENT_HTML5, 'UTF-8');
        $text = str_replace(["\r\n", "\r", "\u{00A0}"], ["\n", "\n", ' '], $text);

        return trim(preg_replace("/\n{3,}/", "\n\n", $text) ?? '');
    }

    /**
     * @return array{entries: list<array{day: int, name: string, title: string, details: string, key: string}>, error: ?string}
     */
    public static function parse(string $source): array
    {
        $entries = [];
        $error = null;
        $current = null;
        foreach (explode("\n", self::text($source)) as $line) {
            $line = trim($line);
            if (preg_match(self::HEADING, $line, $match) === 1) {
                if ($current !== null) {
                    $entries[] = $current;
                }
                $day = (int) $match[2];
                if ($day < 1 || $day > self::MAX_DAY) {
                    $error ??= 'Day numbers must be from 1 to '.self::MAX_DAY.'.';
                }
                $title = Str::limit(trim($match[3]), 200, '');
                $current = ['day' => $day, 'title' => $title, 'details' => '', 'heading' => $line];
            } elseif ($current !== null && $line !== '') {
                $current['details'] = ltrim($current['details']."\n".$line);
            }
        }
        if ($current !== null) {
            $entries[] = $current;
        }

        $seen = [];
        $result = [];
        foreach ($entries as $entry) {
            $name = Str::limit("Day {$entry['day']}: {$entry['title']}", 255, '');
            $key = self::key($name);
            if (isset($seen[$key])) {
                continue;
            }
            $seen[$key] = true;
            $result[] = ['day' => $entry['day'], 'name' => $name, 'title' => $entry['title'],
                'details' => Str::limit($entry['details'], 5000, ''), 'key' => $key];
        }
        if (count($result) > self::MAX_ENTRIES) {
            $error ??= 'The scope has more than '.self::MAX_ENTRIES.' days or steps. Split it before creating tasks.';
        }

        return ['entries' => $result, 'error' => $error];
    }

    /** Lower-cased, space-collapsed name: editing the details keeps a task matched to its heading. */
    public static function key(string $name): string
    {
        return hash('sha256', mb_strtolower(preg_replace('/\s+/u', ' ', trim($name)) ?? ''));
    }

    public static function dateFor(?CarbonImmutable $start, int $day): ?string
    {
        return $start?->addDays($day - 1)->toDateString();
    }

    /** The schedule with each day's date and the task already made for it, if any. */
    public static function schedule(Project $project): array
    {
        [$from, $text] = self::source($project);
        $parsed = self::parse($text);
        $start = $project->starts_on ? CarbonImmutable::parse($project->starts_on) : null;
        $tasks = $project->tasks()->where(fn ($query) => $query
            ->whereIn('scope_key', array_column($parsed['entries'], 'key'))
            ->orWhereIn('name', array_column($parsed['entries'], 'name')))
            ->get(['id', 'name', 'status', 'scope_key']);

        return [
            'source' => $parsed['entries'] === [] ? null : $from,
            'starts_on' => $start?->toDateString(),
            'error' => $parsed['error'],
            'entries' => array_map(function (array $entry) use ($start, $tasks): array {
                $task = self::match($tasks, $entry);

                return ['day' => $entry['day'], 'name' => $entry['name'], 'title' => $entry['title'], 'details' => $entry['details'],
                    'date' => self::dateFor($start, $entry['day']),
                    'task' => $task ? ['id' => $task->id, 'name' => $task->name, 'status' => $task->status] : null];
            }, $parsed['entries']),
        ];
    }

    /** @param iterable<Task> $tasks */
    public static function match(iterable $tasks, array $entry): ?Task
    {
        foreach ($tasks as $task) {
            if ($task->scope_key === $entry['key'] || $task->name === $entry['name']) {
                return $task;
            }
        }

        return null;
    }
}
