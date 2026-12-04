<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        if (DB::table('hosting_connections')->where('id', 1)->exists()) {
            $now = now();
            foreach (['bluehost-connection', 'bluehost-mail'] as $key) {
                DB::table('module_installations')->insertOrIgnore([
                    'module_key' => $key, 'installed_at' => $now, 'created_at' => $now, 'updated_at' => $now,
                ]);
            }
        }
    }

    public function down(): void
    {
        // Preserve activation choices across a code rollback.
    }
};
