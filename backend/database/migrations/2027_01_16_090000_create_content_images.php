<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Images inside help and training articles, served by the new CRM instead of the old one.
        Schema::create('content_images', function (Blueprint $table): void {
            $table->id();
            $table->char('hash', 40)->unique();
            $table->string('mime', 40);
            $table->unsignedInteger('size');
            // sha1 of the legacy path it was copied from, so a re-run of the import reuses it.
            $table->char('source_key', 40)->nullable()->unique();
            $table->timestamp('created_at')->nullable();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('content_images');
    }
};
