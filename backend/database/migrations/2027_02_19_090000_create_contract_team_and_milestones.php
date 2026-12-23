<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Who works on a contract and who may open it, its milestones, the invoices and
 * estimates that belong to it, what each attachment is, and which account paid an expense. Only adds tables
 * and empty columns.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('agreements', function (Blueprint $table): void {
            // Only the people assigned, whoever wrote it and administrators can open it.
            $table->boolean('restricted')->default(false);
        });

        Schema::create('agreement_assignees', function (Blueprint $table): void {
            $table->foreignId('agreement_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->primary(['agreement_id', 'user_id']);
        });

        Schema::create('agreement_milestones', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('agreement_id')->constrained()->cascadeOnDelete();
            $table->string('name', 180);
            $table->date('due_on')->nullable();
            $table->unsignedBigInteger('amount_cents')->nullable();
            $table->text('notes')->nullable();
            $table->timestamp('completed_at')->nullable();
            $table->foreignId('completed_by')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('due_alerted_at')->nullable();
            $table->timestamps();
            $table->index(['completed_at', 'due_on']);
        });

        Schema::table('sales_documents', function (Blueprint $table): void {
            $table->foreignId('agreement_id')->nullable()->constrained()->nullOnDelete();
        });

        Schema::table('customer_files', function (Blueprint $table): void {
            // What an attachment of a contract is: an exhibit, a warranty… Labelled files the customer may see are on the signing page.
            $table->string('label', 20)->nullable();
            // The customer signed with it in front of them, so it can't change until the signature is gone.
            $table->boolean('signed_with')->default(false);
        });

        Schema::table('expenses', function (Blueprint $table): void {
            // The bank account or company card it was paid with. Empty: the account chosen in the accounting settings.
            $table->foreignId('paid_from_account_id')->nullable()->constrained('ledger_accounts')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('expenses', fn (Blueprint $table) => $table->dropConstrainedForeignId('paid_from_account_id'));
        Schema::table('customer_files', fn (Blueprint $table) => $table->dropColumn(['label', 'signed_with']));
        Schema::table('sales_documents', fn (Blueprint $table) => $table->dropConstrainedForeignId('agreement_id'));
        Schema::dropIfExists('agreement_milestones');
        Schema::dropIfExists('agreement_assignees');
        Schema::table('agreements', fn (Blueprint $table) => $table->dropColumn('restricted'));
    }
};
