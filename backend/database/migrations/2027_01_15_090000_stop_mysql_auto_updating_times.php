<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    /**
     * On MySQL 5.7 (Bluehost) the first NOT NULL TIMESTAMP column of a table silently gets
     * ON UPDATE CURRENT_TIMESTAMP, so any later save moved a timer's start, an appointment's
     * start, a reminder's time or a call's time to "now". Redefine those columns without it.
     */
    private const COLUMNS = [
        'time_entries' => 'started_at',
        'appointments' => 'starts_at',
        'reminders' => 'remind_at',
        'call_logs' => 'called_at',
    ];

    public function up(): void
    {
        if (! in_array(DB::connection()->getDriverName(), ['mysql', 'mariadb'], true)) {
            return;
        }
        foreach (self::COLUMNS as $table => $column) {
            DB::statement("ALTER TABLE `{$table}` MODIFY `{$column}` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP");
        }
    }

    public function down(): void
    {
        // Nothing to undo: the old behavior was a bug.
    }
};
