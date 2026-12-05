<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Required scheduling times become dateTime columns with no default, so no
 * zero date is ever stored, and the connection is reset to its strict mode.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (DB::getDriverName() !== 'mysql') {
            return;
        }

        Schema::table('appointments', function (Blueprint $table) {
            $table->dateTime('starts_at')->change();
            $table->dateTime('ends_at')->change();
        });
        Schema::table('reminders', function (Blueprint $table) {
            $table->dateTime('remind_at')->change();
        });
        Schema::table('call_logs', function (Blueprint $table) {
            $table->dateTime('called_at')->change();
        });

        DB::reconnect();
    }

    public function down(): void
    {
        //
    }
};
