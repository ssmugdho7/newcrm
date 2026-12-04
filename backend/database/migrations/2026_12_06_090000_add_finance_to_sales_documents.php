<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('sales_documents', function (Blueprint $table) {
            $table->date('issue_date')->nullable()->after('notes');
            $table->date('due_date')->nullable()->after('issue_date');
            $table->unsignedBigInteger('subtotal_cents')->default(0)->after('items');
            $table->unsignedBigInteger('discount_cents')->default(0)->after('subtotal_cents');
            $table->unsignedSmallInteger('tax_basis_points')->default(0)->after('discount_cents');
            $table->unsignedBigInteger('tax_cents')->default(0)->after('tax_basis_points');
            $table->unsignedBigInteger('paid_cents')->default(0)->after('total_cents');
            $table->string('recurrence', 12)->nullable()->after('paid_cents');
            $table->date('next_recurs_on')->nullable()->after('recurrence');
            $table->date('recurrence_ends_on')->nullable()->after('next_recurs_on');
            $table->foreignId('source_document_id')->nullable()->after('customer_account_id')->constrained('sales_documents')->nullOnDelete();
            $table->index(['kind', 'status', 'deleted_at', 'due_date'], 'sales_docs_receivables');
            $table->index(['recurrence', 'next_recurs_on'], 'sales_docs_recurring');
        });

        DB::table('sales_documents')->update(['subtotal_cents' => DB::raw('total_cents')]);

        Schema::create('sales_payments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('sales_document_id')->constrained()->restrictOnDelete();
            $table->unsignedBigInteger('amount_cents');
            $table->date('paid_on');
            $table->string('method', 20);
            $table->string('reference', 120)->nullable();
            $table->string('note', 500)->nullable();
            $table->foreignId('recorded_by')->constrained('users')->restrictOnDelete();
            $table->timestamps();
            $table->softDeletes();
            $table->foreignId('deleted_by')->nullable()->constrained('users')->nullOnDelete();
            $table->index(['sales_document_id', 'deleted_at']);
            $table->index(['deleted_at', 'paid_on']);
        });

        Schema::create('expenses', function (Blueprint $table) {
            $table->id();
            $table->string('category', 30);
            $table->string('title', 160);
            $table->string('vendor', 120)->nullable();
            $table->unsignedBigInteger('amount_cents');
            $table->date('spent_on');
            $table->boolean('billable')->default(false);
            $table->text('notes')->nullable();
            $table->foreignId('customer_account_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('project_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('recorded_by')->constrained('users')->restrictOnDelete();
            $table->timestamps();
            $table->softDeletes();
            $table->foreignId('deleted_by')->nullable()->constrained('users')->nullOnDelete();
            $table->index(['deleted_at', 'spent_on']);
            $table->index(['deleted_at', 'category', 'spent_on']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('expenses');
        Schema::dropIfExists('sales_payments');
        Schema::table('sales_documents', function (Blueprint $table) {
            $table->dropIndex('sales_docs_receivables');
            $table->dropIndex('sales_docs_recurring');
            $table->dropConstrainedForeignId('source_document_id');
            $table->dropColumn(['issue_date', 'due_date', 'subtotal_cents', 'discount_cents', 'tax_basis_points', 'tax_cents', 'paid_cents', 'recurrence', 'next_recurs_on', 'recurrence_ends_on']);
        });
    }
};
