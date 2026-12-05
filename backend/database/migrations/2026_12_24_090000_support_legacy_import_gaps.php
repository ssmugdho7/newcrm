<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Standalone tasks: to-dos that belong to no project, optionally about a customer or lead.
        Schema::table('tasks', function (Blueprint $table): void {
            $table->foreignId('project_id')->nullable()->change();
            $table->foreignId('created_by')->nullable()->after('project_id')->constrained('users')->nullOnDelete();
            $table->foreignId('customer_account_id')->nullable()->after('created_by')->constrained()->nullOnDelete();
            $table->foreignId('lead_id')->nullable()->after('customer_account_id')->constrained()->nullOnDelete();
        });
        Schema::table('time_entries', function (Blueprint $table): void {
            $table->foreignId('project_id')->nullable()->change();
        });

        // A legacy contact can share an email with a staff member, and a legacy staff member can have
        // none. Such people are imported without sign-in, so an email is no longer required.
        Schema::table('users', function (Blueprint $table): void {
            $table->string('email')->nullable()->change();
        });

        // Attachments on contracts, proposals, estimates, invoices and expenses.
        Schema::table('customer_files', function (Blueprint $table): void {
            $table->foreignId('customer_account_id')->nullable()->change();
            $table->foreignId('agreement_id')->nullable()->after('project_id')->constrained()->nullOnDelete();
            $table->foreignId('sales_document_id')->nullable()->after('agreement_id')->constrained()->nullOnDelete();
            $table->foreignId('expense_id')->nullable()->after('sales_document_id')->constrained()->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('customer_files', function (Blueprint $table): void {
            $table->dropConstrainedForeignId('expense_id');
            $table->dropConstrainedForeignId('sales_document_id');
            $table->dropConstrainedForeignId('agreement_id');
        });
        Schema::table('tasks', function (Blueprint $table): void {
            $table->dropConstrainedForeignId('lead_id');
            $table->dropConstrainedForeignId('customer_account_id');
            $table->dropConstrainedForeignId('created_by');
        });
    }
};
