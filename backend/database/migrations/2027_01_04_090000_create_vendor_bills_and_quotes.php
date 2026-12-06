<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // A price a vendor offered for work or materials: received, accepted or declined, optionally turned into an order.
        Schema::create('vendor_quotes', function (Blueprint $table): void {
            $table->id();
            $table->string('number', 60)->nullable();
            $table->foreignId('vendor_id')->constrained()->restrictOnDelete();
            $table->foreignId('project_id')->nullable()->constrained()->nullOnDelete();
            $table->string('title', 180);
            $table->unsignedBigInteger('amount_cents');
            $table->date('quoted_on')->nullable();
            $table->date('valid_until')->nullable();
            $table->string('status', 12)->default('received');
            $table->text('notes')->nullable();
            $table->foreignId('purchase_order_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('created_by')->constrained('users')->restrictOnDelete();
            $table->unsignedInteger('revision')->default(1);
            $table->timestamps();
            $table->softDeletes();
            $table->foreignId('deleted_by')->nullable()->constrained('users')->nullOnDelete();
            $table->index(['deleted_at', 'status', 'id']);
            $table->index(['vendor_id', 'deleted_at']);
        });

        // What the company owes a vendor, with the payments made against it.
        Schema::create('vendor_bills', function (Blueprint $table): void {
            $table->id();
            $table->string('number', 60)->nullable();
            $table->foreignId('vendor_id')->constrained()->restrictOnDelete();
            $table->foreignId('project_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('purchase_order_id')->nullable()->constrained()->nullOnDelete();
            $table->string('title', 180);
            $table->unsignedBigInteger('amount_cents');
            $table->unsignedBigInteger('paid_cents')->default(0);
            $table->date('billed_on');
            $table->date('due_on')->nullable();
            $table->timestamp('voided_at')->nullable();
            $table->text('notes')->nullable();
            $table->foreignId('expense_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('created_by')->constrained('users')->restrictOnDelete();
            $table->unsignedInteger('revision')->default(1);
            $table->timestamps();
            $table->softDeletes();
            $table->foreignId('deleted_by')->nullable()->constrained('users')->nullOnDelete();
            $table->index(['deleted_at', 'due_on', 'id']);
            $table->index(['vendor_id', 'deleted_at']);
        });

        Schema::create('vendor_bill_payments', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('vendor_bill_id')->constrained()->cascadeOnDelete();
            $table->unsignedBigInteger('amount_cents');
            $table->date('paid_on');
            $table->string('method', 20);
            $table->string('reference', 120)->nullable();
            $table->foreignId('recorded_by')->constrained('users')->restrictOnDelete();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('vendor_bill_payments');
        Schema::dropIfExists('vendor_bills');
        Schema::dropIfExists('vendor_quotes');
    }
};
