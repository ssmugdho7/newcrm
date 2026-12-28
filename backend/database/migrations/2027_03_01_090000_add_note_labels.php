<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/** The sources and types the company added to its notes in the legacy CRM, under the same keys, so an export from there imports with them. */
return new class extends Migration
{
    private const LABELS = [
        'source' => ['crm_note' => ['CRM notes', '#98A437'], 'modules_notes' => ['Module notes', '#3598DB'], 'custom_training' => ['Training', '#083DBA']],
        'type' => ['private' => ['Private', '#7C3AED'], 'custom_code' => ['Source code', '#555555']],
    ];

    public function up(): void
    {
        foreach (self::LABELS as $kind => $labels) {
            $position = (int) DB::table('note_labels')->where('kind', $kind)->max('position');
            foreach ($labels as $key => [$name, $color]) {
                // "Private" decides who can see a note, so its key has to stay.
                DB::table('note_labels')->insertOrIgnore(['kind' => $kind, 'key' => $key, 'name' => $name, 'color' => $color, 'position' => ++$position, 'system' => $key === 'private', 'created_at' => now(), 'updated_at' => now()]);
            }
        }
    }

    public function down(): void
    {
        foreach (self::LABELS as $kind => $labels) {
            DB::table('note_labels')->where('kind', $kind)->whereIn('key', array_keys($labels))->delete();
        }
    }
};
