<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Old CRM files the import copied into the media library, so a repeat run reuses them.
        Schema::table('media_files', function (Blueprint $table): void {
            $table->char('source_key', 40)->nullable()->unique()->after('public_key');
        });
    }

    public function down(): void
    {
        Schema::table('media_files', function (Blueprint $table): void {
            $table->dropUnique(['source_key']);
            $table->dropColumn('source_key');
        });
    }
};
