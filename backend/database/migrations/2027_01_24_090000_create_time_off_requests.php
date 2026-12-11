<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Time off requests (legacy smartchoice_time_off). Start and end are instants (UTC), not whole days:
        // the legacy requests ran from a few hours to several days. dateTime, not timestamp, so MySQL 5.7
        // doesn't auto-update them.
        Schema::create('time_off_requests', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('leave_type', 40);
            $table->string('subject', 190);
            $table->dateTime('starts_at');
            $table->dateTime('ends_at');
            $table->text('reason')->nullable();
            $table->string('status', 20)->default('pending');
            $table->foreignId('reviewed_by')->nullable()->constrained('users')->nullOnDelete();
            $table->dateTime('reviewed_at')->nullable();
            $table->text('review_note')->nullable();
            $table->timestamps();
            $table->index(['status', 'starts_at']);
            $table->index(['user_id', 'starts_at']);
        });

        // People told about a request (legacy scto_recipients). They can see it; they don't approve it.
        Schema::create('time_off_recipients', function (Blueprint $table): void {
            $table->foreignId('time_off_request_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->primary(['time_off_request_id', 'user_id']);
            $table->index('user_id');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('time_off_recipients');
        Schema::dropIfExists('time_off_requests');
    }
};
