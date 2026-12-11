<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // A personal daily work log (legacy smart_daily_productivity entries). Scores aren't carried over.
        Schema::create('work_log_entries', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->date('worked_on');
            $table->string('title', 255);
            $table->text('description')->nullable();
            $table->unsignedSmallInteger('minutes')->nullable();
            $table->string('category', 30)->default('other');
            $table->timestamps();
            $table->index(['user_id', 'worked_on']);
            $table->index('worked_on');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('work_log_entries');
    }
};
