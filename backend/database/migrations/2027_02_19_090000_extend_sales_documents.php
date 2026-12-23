<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * What legacy estimates and invoices kept besides the lines: project, sale agent, reference, addresses, a private
 * note, terms, and the customer's answer to an estimate. Only adds empty columns.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('sales_documents', function (Blueprint $table): void {
            $table->foreignId('project_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('sale_agent_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('reference', 100)->nullable();
            // Printed instead of the customer's own billing address when filled in.
            $table->string('billing_address', 500)->nullable();
            $table->string('shipping_address', 500)->nullable();
            // Staff only.
            $table->text('admin_note')->nullable();
            $table->text('terms')->nullable();
            // The customer's answer to an estimate: accepted (signed, or marked by staff) or declined.
            $table->string('answer', 10)->nullable();
            $table->timestamp('answered_at')->nullable();
            $table->string('signer_name', 120)->nullable();
            $table->string('signer_email', 254)->nullable();
            $table->string('signer_ip', 45)->nullable();
            $table->mediumText('signature')->nullable();
            $table->boolean('reminders_paused')->default(false);
            $table->index(['kind', 'issue_date']);
        });

        // A task about one estimate or invoice, listed on its page.
        Schema::table('tasks', fn (Blueprint $table) => $table->foreignId('sales_document_id')->nullable()->constrained()->nullOnDelete());

        Schema::table('document_number_sequences', function (Blueprint $table): void {
            $table->text('default_notes')->nullable();
            $table->text('default_terms')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('tasks', fn (Blueprint $table) => $table->dropConstrainedForeignId('sales_document_id'));
        Schema::table('document_number_sequences', fn (Blueprint $table) => $table->dropColumn(['default_notes', 'default_terms']));
        Schema::table('sales_documents', function (Blueprint $table): void {
            $table->dropIndex(['kind', 'issue_date']);
            $table->dropConstrainedForeignId('project_id');
            $table->dropConstrainedForeignId('sale_agent_id');
            $table->dropColumn(['reference', 'billing_address', 'shipping_address', 'admin_note', 'terms', 'answer', 'answered_at', 'signer_name', 'signer_email', 'signer_ip', 'signature', 'reminders_paused']);
        });
    }
};
