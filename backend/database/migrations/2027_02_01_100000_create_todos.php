<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // A staff member's own to-do list (legacy tbltodos), shown as a list or a board: to do, in progress, done.
        Schema::create('todos', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('body', 1000);
            $table->string('status', 12)->default('todo');
            $table->integer('position')->default(0);
            $table->dateTime('done_at')->nullable();
            $table->timestamps();
            $table->index(['user_id', 'status', 'position']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('todos');
    }
};
