<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Websites, suppliers and phone numbers staff keep at hand (legacy bookmarks).
        Schema::create('staff_links', function (Blueprint $table): void {
            $table->id();
            $table->string('title', 150);
            $table->string('url', 2048)->nullable();
            $table->string('group_name', 100)->nullable();
            $table->string('phone', 50)->nullable();
            $table->string('email', 254)->nullable();
            $table->text('notes')->nullable();
            $table->text('tags'); // a JSON list, kept as text so a search finds words in it
            $table->boolean('is_private')->default(false);
            $table->foreignId('created_by')->constrained('users')->cascadeOnDelete();
            $table->timestamps();
            $table->index(['is_private', 'created_by']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('staff_links');
    }
};
