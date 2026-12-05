<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('support_tickets', function (Blueprint $table): void {
            $table->string('priority', 10)->default('normal')->after('status');
            // Set when staff open a ticket for a contact (phone call, walk-in).
            $table->foreignId('opened_by')->nullable()->after('contact_id')->constrained('users')->nullOnDelete();
        });

        Schema::create('support_attachments', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('support_ticket_id')->constrained()->cascadeOnDelete();
            $table->foreignId('support_reply_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('uploaded_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('name', 180);
            $table->uuid('blob_id')->unique();
            $table->unsignedInteger('size');
            $table->timestamps();
            $table->index(['support_ticket_id', 'id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('support_attachments');
        Schema::table('support_tickets', function (Blueprint $table): void {
            $table->dropConstrainedForeignId('opened_by');
            $table->dropColumn('priority');
        });
    }
};
