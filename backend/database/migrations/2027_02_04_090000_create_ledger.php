<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * The accounting ledger: a chart of accounts and double-entry journal entries. Invoices, credit
 * notes, payments and expenses post their own entries automatically; staff add journal entries
 * and transfers by hand.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('ledger_accounts', function (Blueprint $table): void {
            $table->id();
            $table->string('name', 120);
            $table->string('number', 20)->nullable();
            $table->string('type', 30);
            $table->string('detail_type', 80)->nullable();
            $table->foreignId('parent_id')->nullable()->constrained('ledger_accounts')->restrictOnDelete();
            $table->string('description', 500)->nullable();
            // Built-in accounts that automatic posting falls back to, such as receivable or cash.
            $table->string('system_key', 40)->nullable()->unique();
            $table->boolean('active')->default(true);
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->index(['type', 'active']);
        });

        Schema::create('ledger_entries', function (Blueprint $table): void {
            $table->id();
            $table->date('entry_date');
            // journal, transfer, invoice, credit_note, payment or expense.
            $table->string('source_type', 20);
            $table->unsignedBigInteger('source_id')->nullable();
            $table->string('number', 60)->nullable();
            $table->string('memo', 500)->nullable();
            $table->foreignId('customer_account_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->unique(['source_type', 'source_id']);
            $table->index(['entry_date', 'id']);
        });

        Schema::create('ledger_lines', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('ledger_entry_id')->constrained()->cascadeOnDelete();
            $table->foreignId('ledger_account_id')->constrained()->restrictOnDelete();
            $table->unsignedBigInteger('debit_cents')->default(0);
            $table->unsignedBigInteger('credit_cents')->default(0);
            $table->string('description', 255)->nullable();
            $table->unsignedSmallInteger('position')->default(0);
            $table->index(['ledger_account_id', 'ledger_entry_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('ledger_lines');
        Schema::dropIfExists('ledger_entries');
        Schema::dropIfExists('ledger_accounts');
    }
};
