<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /** Staff notes on a customer or project. Leads keep their own lead_notes. */
    public function up(): void
    {
        Schema::create('record_notes', function (Blueprint $table): void {
            $table->id();
            $table->string('subject_type', 20);
            $table->unsignedBigInteger('subject_id');
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->string('title', 150)->nullable();
            $table->text('body');
            $table->boolean('is_private')->default(false);
            $table->boolean('is_pinned')->default(false);
            $table->timestamp('edited_at')->nullable();
            $table->timestamps();
            $table->softDeletes();
            $table->foreignId('deleted_by')->nullable()->constrained('users')->nullOnDelete();
            $table->index(['subject_type', 'subject_id', 'deleted_at', 'created_at'], 'record_notes_subject_index');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('record_notes');
    }
};
