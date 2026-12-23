<?php

namespace App\Support;

use Carbon\CarbonImmutable;

/** A record that repeats every so many days, weeks, months or years: repeat_every, repeat_unit, repeat_cycles, repeat_count, next_repeat_on. */
trait Repeats
{
    public function repeats(): bool
    {
        return $this->repeat_every !== null && $this->repeat_unit !== null;
    }

    /** The date one cycle after $from; months and years never overflow (31 Jan + 1 month = 28/29 Feb). */
    public function repeatAfter(CarbonImmutable $from): CarbonImmutable
    {
        $every = max(1, (int) $this->repeat_every);

        return match ($this->repeat_unit) {
            'day' => $from->addDays($every),
            'week' => $from->addWeeks($every),
            'year' => $from->addYearsNoOverflow($every),
            default => $from->addMonthsNoOverflow($every),
        };
    }

    /**
     * Sets or clears the schedule. The first copy is due one cycle after $from. Changing the rule, or the day it counts from, restarts the count.
     *
     * @param  array<string, mixed>  $input
     */
    public function setRepeat(array $input, CarbonImmutable $from, bool $moved): void
    {
        $every = $input['repeat_every'] ?? null;
        if ($every === null) {
            $this->forceFill(['repeat_every' => null, 'repeat_unit' => null, 'repeat_cycles' => null, 'next_repeat_on' => null]);

            return;
        }
        $cycles = $input['repeat_cycles'] ?? null;
        $finished = $cycles !== null && $this->repeat_count >= $cycles;
        $changed = $moved || (int) $this->repeat_every !== (int) $every || $this->repeat_unit !== $input['repeat_unit'] || ($this->next_repeat_on === null && ! $finished);
        $this->forceFill(['repeat_every' => (int) $every, 'repeat_unit' => $input['repeat_unit'], 'repeat_cycles' => $cycles]);
        if ($changed) {
            $this->forceFill(['repeat_count' => 0, 'next_repeat_on' => $this->repeatAfter($from)->toDateString()]);
        } elseif ($finished) {
            $this->forceFill(['next_repeat_on' => null]);
        }
    }

    /** One more copy was made for $on. */
    public function repeated(CarbonImmutable $on): void
    {
        $count = $this->repeat_count + 1;
        $finished = $this->repeat_cycles !== null && $count >= $this->repeat_cycles;
        $this->forceFill(['repeat_count' => $count, 'next_repeat_on' => $finished ? null : $this->repeatAfter($on)->toDateString()])->save();
    }
}
