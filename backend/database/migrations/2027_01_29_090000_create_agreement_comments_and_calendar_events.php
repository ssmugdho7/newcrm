<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Comments on contracts and proposals between staff and the customer (legacy contract_comments and
 * proposal_comments), and personal calendar events for staff (legacy tblevents).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('agreement_comments', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('agreement_id')->constrained()->cascadeOnDelete();
            // Staff or a signed-in customer contact. Comments from the emailed link have no user, only a name.
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->string('author_name', 120)->nullable();
            $table->boolean('from_customer')->default(false);
            $table->text('body');
            $table->dateTime('created_at')->nullable();
            $table->dateTime('updated_at')->nullable();
            $table->index(['agreement_id', 'created_at']);
        });

        Schema::create('calendar_events', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('title', 150);
            $table->text('description')->nullable();
            $table->dateTime('starts_at');
            $table->dateTime('ends_at')->nullable();
            // Shared events show on every staff member's calendar; the rest only on the owner's.
            $table->boolean('is_public')->default(false);
            $table->string('color', 7)->nullable();
            $table->dateTime('created_at')->nullable();
            $table->dateTime('updated_at')->nullable();
            $table->index(['starts_at', 'user_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('calendar_events');
        Schema::dropIfExists('agreement_comments');
    }
};
