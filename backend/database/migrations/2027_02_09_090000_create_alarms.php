<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Daily alarms: a staff member's repeating ring at a time of day, optionally about a task. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('alarms', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('task_id')->nullable()->constrained()->nullOnDelete();
            $table->string('title', 160);
            $table->string('note', 500)->nullable();
            $table->string('time', 5);
            $table->json('days');
            $table->string('timezone', 64);
            $table->string('sound', 20)->default('chime');
            // An uploaded sound (sound = custom), such as the old CRM's spoken alarm clips.
            $table->string('audio_path', 255)->nullable();
            $table->string('audio_name', 120)->nullable();
            $table->boolean('email')->default(false);
            $table->boolean('active')->default(true);
            $table->timestamp('next_fire_at')->nullable();
            $table->timestamp('last_fired_at')->nullable();
            $table->timestamp('dismissed_at')->nullable();
            $table->unsignedBigInteger('legacy_id')->nullable()->unique();
            $table->timestamps();
            $table->index(['active', 'next_fire_at']);
            $table->index(['user_id', 'last_fired_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('alarms');
    }
};
