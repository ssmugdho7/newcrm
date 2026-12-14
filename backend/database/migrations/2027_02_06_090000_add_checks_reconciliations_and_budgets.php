<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Accounting extras: checks written from a bank account, bank and card reconciliations (each
 * journal line remembers the reconciliation that cleared it) and yearly budgets by account.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('ledger_checks', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('ledger_account_id')->constrained()->restrictOnDelete();
            $table->unsignedInteger('check_number');
            $table->date('check_date');
            $table->string('payee', 150);
            $table->foreignId('vendor_id')->nullable()->constrained()->nullOnDelete();
            $table->string('payee_address', 500)->nullable();
            $table->unsignedBigInteger('amount_cents');
            $table->string('memo', 255)->nullable();
            // [{account_id, amount_cents, description}]: what the check pays for.
            $table->json('lines');
            // issued or void
            $table->string('status', 10)->default('issued');
            $table->timestamp('voided_at')->nullable();
            $table->foreignId('voided_by')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->unique(['ledger_account_id', 'check_number']);
            $table->index(['check_date', 'id']);
        });

        Schema::create('ledger_reconciliations', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('ledger_account_id')->constrained()->restrictOnDelete();
            $table->date('statement_date');
            // Signed, in the account's own direction: what the bank or card statement says.
            $table->bigInteger('statement_balance_cents');
            $table->bigInteger('opening_balance_cents');
            $table->bigInteger('cleared_balance_cents')->nullable();
            // in_progress or finished
            $table->string('status', 12)->default('in_progress');
            $table->timestamp('finished_at')->nullable();
            $table->foreignId('finished_by')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->index(['ledger_account_id', 'status']);
        });

        Schema::table('ledger_lines', function (Blueprint $table): void {
            $table->foreignId('reconciliation_id')->nullable()->after('position')->constrained('ledger_reconciliations')->nullOnDelete();
        });

        Schema::create('ledger_budgets', function (Blueprint $table): void {
            $table->id();
            $table->string('name', 120);
            // First day of the financial year the budget covers.
            $table->date('year_start');
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->unique(['year_start', 'name']);
        });

        Schema::create('ledger_budget_lines', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('ledger_budget_id')->constrained()->cascadeOnDelete();
            $table->foreignId('ledger_account_id')->constrained()->cascadeOnDelete();
            // Twelve amounts in cents, one per month of the financial year.
            $table->json('amounts');
            $table->unique(['ledger_budget_id', 'ledger_account_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('ledger_budget_lines');
        Schema::dropIfExists('ledger_budgets');
        Schema::table('ledger_lines', function (Blueprint $table): void {
            $table->dropConstrainedForeignId('reconciliation_id');
        });
        Schema::dropIfExists('ledger_reconciliations');
        Schema::dropIfExists('ledger_checks');
    }
};
