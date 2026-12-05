<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

/** Support for importing the legacy CRM: an ID map, legacy passwords, document numbers and public link hashes. */
return new class extends Migration
{
    public function up(): void
    {
        // One row per imported legacy record, so a repeated import updates instead of duplicating.
        Schema::create('legacy_records', function (Blueprint $table) {
            $table->id();
            $table->string('source', 60);
            $table->unsignedBigInteger('source_id');
            $table->string('target', 60);
            $table->unsignedBigInteger('target_id');
            $table->timestamps();
            $table->unique(['source', 'source_id']);
            $table->index(['target', 'target_id']);
        });

        Schema::table('users', function (Blueprint $table) {
            // The legacy CRM's own password hash. Checked once at sign-in, then replaced by a Laravel hash.
            $table->string('legacy_password_hash')->nullable();
        });

        Schema::table('sales_documents', function (Blueprint $table) {
            // Legacy formatted number (for example INV-000123), kept so customers recognise their documents.
            $table->string('number', 40)->nullable();
            // Secret part of the public link (/invoice/{id}/{hash}), as in legacy emails.
            $table->string('public_hash', 64)->nullable()->unique();
        });

        DB::table('sales_documents')->whereNull('public_hash')->orderBy('id')->lazyById()->each(function (object $row): void {
            DB::table('sales_documents')->where('id', $row->id)->update(['public_hash' => Str::random(32)]);
        });
    }

    public function down(): void
    {
        Schema::table('sales_documents', function (Blueprint $table) {
            $table->dropUnique(['public_hash']);
            $table->dropColumn(['number', 'public_hash']);
        });
        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn('legacy_password_hash');
        });
        Schema::dropIfExists('legacy_records');
    }
};
