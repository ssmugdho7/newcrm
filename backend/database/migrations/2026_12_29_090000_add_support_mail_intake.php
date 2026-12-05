<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * A department can collect a mailbox over IMAP: new emails from customer contacts become
     * tickets, and replies to ticket emails become ticket replies. Each imported email is kept
     * by Message-ID so it is never imported twice.
     */
    public function up(): void
    {
        Schema::table('support_departments', function (Blueprint $table): void {
            $table->boolean('mail_enabled')->default(false);
            $table->string('imap_host', 255)->nullable();
            $table->unsignedSmallInteger('imap_port')->nullable();
            $table->string('imap_encryption', 10)->nullable();
            $table->string('imap_username', 254)->nullable();
            $table->text('imap_password')->nullable();
            $table->string('imap_folder', 120)->nullable();
            $table->boolean('imap_delete_after_import')->default(false);
            $table->timestamp('mail_checked_at')->nullable();
            $table->string('mail_error', 500)->nullable();
        });

        Schema::create('support_mail_messages', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('support_department_id')->nullable()->constrained()->nullOnDelete();
            $table->string('message_hash', 64)->unique();
            $table->string('from_email', 254)->nullable();
            $table->string('subject', 255)->nullable();
            $table->string('outcome', 20);
            $table->foreignId('support_ticket_id')->nullable()->constrained()->nullOnDelete();
            $table->timestamps();
            $table->index(['support_department_id', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('support_mail_messages');
        Schema::table('support_departments', function (Blueprint $table): void {
            $table->dropColumn(['mail_enabled', 'imap_host', 'imap_port', 'imap_encryption', 'imap_username', 'imap_password', 'imap_folder', 'imap_delete_after_import', 'mail_checked_at', 'mail_error']);
        });
    }
};
