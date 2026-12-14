<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Texting and calling through Twilio (the legacy core SMS triggers and the Smart Choice Call Center
 * add-on). Texts get their own table; calls placed or received through Twilio are call logs with a
 * provider id, a status and an optional recording.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('text_messages', function (Blueprint $table) {
            $table->id();
            // The lead or customer the number belongs to, when one matches.
            $table->string('subject_type', 20)->nullable();
            $table->unsignedBigInteger('subject_id')->nullable();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->string('direction', 10);
            // The customer's number in E.164, whichever way the text went.
            $table->string('phone', 20);
            $table->text('body');
            $table->string('status', 20);
            $table->string('error', 255)->nullable();
            // 'manual', or the automatic text that sent it (for example 'invoice_overdue').
            $table->string('trigger', 40)->default('manual');
            $table->string('provider_sid', 64)->nullable()->unique();
            $table->dateTime('read_at')->nullable();
            $table->timestamps();
            $table->index(['phone', 'created_at']);
            $table->index(['subject_type', 'subject_id', 'created_at']);
            $table->index(['direction', 'read_at']);
        });

        // Numbers that replied STOP. Automatic and manual texts skip them until they reply START.
        Schema::create('phone_opt_outs', function (Blueprint $table) {
            $table->id();
            $table->string('phone', 20)->unique();
            $table->dateTime('opted_out_at');
            $table->timestamps();
        });

        Schema::table('call_logs', function (Blueprint $table) {
            $table->string('provider_sid', 64)->nullable()->unique()->after('called_at');
            // Twilio's call status while a call is live: queued, ringing, in-progress, completed, busy, failed, no-answer, canceled.
            $table->string('status', 20)->nullable()->after('provider_sid');
            $table->unsignedInteger('duration_seconds')->nullable()->after('duration_minutes');
            $table->string('disposition', 80)->nullable()->after('outcome');
            $table->string('recording_sid', 64)->nullable()->after('status');
            $table->unsignedInteger('recording_seconds')->nullable()->after('recording_sid');
            // Imported legacy recordings, kept in private storage.
            $table->string('recording_path', 255)->nullable()->after('recording_seconds');
        });
        // Twilio calls can arrive before anyone is linked to them, and the system places them.
        Schema::table('call_logs', function (Blueprint $table) {
            $table->unsignedBigInteger('subject_id')->nullable()->change();
            $table->string('subject_type', 20)->nullable()->change();
            $table->unsignedBigInteger('user_id')->nullable()->change();
        });

        // When the day-before reminder text went out, so it is sent once.
        Schema::table('appointments', function (Blueprint $table) {
            $table->dateTime('reminder_texted_at')->nullable();
        });

        // The staff member's own phone: Twilio rings it first when they place a call from the CRM.
        Schema::table('users', function (Blueprint $table) {
            $table->string('call_phone', 20)->nullable()->after('locale');
        });
    }

    public function down(): void
    {
        Schema::table('users', fn (Blueprint $table) => $table->dropColumn('call_phone'));
        Schema::table('appointments', fn (Blueprint $table) => $table->dropColumn('reminder_texted_at'));
        Schema::table('call_logs', function (Blueprint $table) {
            $table->dropUnique(['provider_sid']);
            $table->dropColumn(['provider_sid', 'status', 'duration_seconds', 'disposition', 'recording_sid', 'recording_seconds', 'recording_path']);
        });
        Schema::dropIfExists('phone_opt_outs');
        Schema::dropIfExists('text_messages');
    }
};
