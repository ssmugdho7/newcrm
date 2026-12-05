<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * MySQL 5.7 (Bluehost) gives every NOT NULL timestamp after the first an
 * implicit zero-date default, which strict mode rejects. This relaxes the
 * zero-date check for this migration run only, so the scheduling migration
 * that follows can create its tables. The next migration turns those columns
 * into dateTime and reconnects, which restores the configured strict mode.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (DB::getDriverName() !== 'mysql') {
            return;
        }

        DB::statement("SET SESSION sql_mode = REPLACE(REPLACE(@@SESSION.sql_mode, 'NO_ZERO_IN_DATE', ''), 'NO_ZERO_DATE', '')");
    }

    public function down(): void
    {
        //
    }
};
