<?php

namespace App\Support;

use Carbon\CarbonInterface;

/** Dates in emails, in the language the email is being written in (the app's locale at that moment). */
final class ReaderDate
{
    /** "January 11, 2027" or "11 de enero de 2027". */
    public static function day(CarbonInterface $date): string
    {
        return app()->getLocale() === 'es' ? $date->locale('es')->translatedFormat('j \d\e F \d\e Y') : $date->format('F j, Y');
    }

    /** "Monday, January 11 at 10:00 AM Eastern time" or "lunes 11 de enero a las 10:00 AM (hora del Este)". */
    public static function visit(CarbonInterface $time): string
    {
        $local = $time->avoidMutation()->setTimezone('America/New_York');
        if (app()->getLocale() !== 'es') {
            return $local->format('l, F j \a\t g:i A').' Eastern time';
        }

        return $local->locale('es')->translatedFormat('l j \d\e F').((int) $local->format('g') === 1 ? ' a la ' : ' a las ').$local->format('g:i A').' (hora del Este)';
    }
}
