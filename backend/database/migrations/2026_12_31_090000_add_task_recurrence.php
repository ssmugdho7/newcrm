<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Repeating tasks, like the legacy CRM's recurring tasks: a fresh copy is created each cycle. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tasks', function (Blueprint $table): void {
            $table->unsignedSmallInteger('repeat_every')->nullable();
            $table->string('repeat_unit', 8)->nullable();
            $table->unsignedSmallInteger('repeat_cycles')->nullable();
            $table->unsignedSmallInteger('repeat_count')->default(0);
            $table->date('next_repeat_on')->nullable();
            $table->foreignId('recurring_parent_id')->nullable()->constrained('tasks')->nullOnDelete();
            $table->index('next_repeat_on');
        });
    }

    public function down(): void
    {
        Schema::table('tasks', function (Blueprint $table): void {
            $table->dropIndex(['next_repeat_on']);
            $table->dropConstrainedForeignId('recurring_parent_id');
            $table->dropColumn(['repeat_every', 'repeat_unit', 'repeat_cycles', 'repeat_count', 'next_repeat_on']);
        });
    }
};
