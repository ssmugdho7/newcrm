<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /** Time each staff member was active in the CRM, one row per person and business day. */
    public function up(): void
    {
        Schema::create('staff_active_days', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->date('day');
            $table->unsignedInteger('active_seconds')->default(0);
            $table->unsignedInteger('idle_count')->default(0);
            $table->boolean('is_active')->default(false);
            $table->timestamp('last_seen_at')->nullable();
            $table->unique(['user_id', 'day']);
            $table->index('day');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('staff_active_days');
    }
};
