<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

/**
 * Several people on one support ticket or lead form. The assigned_to columns stay and keep the first
 * person, so nothing is lost if an earlier release has to run on this database again.
 */
return new class extends Migration
{
    private const TABLES = ['support_ticket_assignees' => 'support_tickets', 'lead_form_assignees' => 'lead_forms'];

    public function up(): void
    {
        foreach (self::TABLES as $table => $records) {
            $key = Str::singular($records).'_id';
            Schema::create($table, function (Blueprint $table) use ($key): void {
                $table->foreignId($key)->constrained()->cascadeOnDelete();
                $table->foreignId('user_id')->constrained()->cascadeOnDelete();
                $table->primary([$key, 'user_id']);
            });
            DB::table($table)->insertUsing([$key, 'user_id'], DB::table($records)->whereNotNull('assigned_to')->select('id', 'assigned_to'));
        }
    }

    public function down(): void
    {
        foreach (array_keys(self::TABLES) as $table) {
            Schema::dropIfExists($table);
        }
    }
};
