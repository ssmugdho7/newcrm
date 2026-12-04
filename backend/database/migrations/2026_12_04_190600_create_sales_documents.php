<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('sales_documents', function (Blueprint $table) {
            $table->id();
            $table->foreignId('customer_account_id')->constrained()->restrictOnDelete();
            $table->foreignId('created_by')->constrained('users')->restrictOnDelete();
            $table->string('kind', 12);
            $table->string('status', 12)->default('draft');
            $table->string('title', 180);
            $table->text('notes')->nullable();
            $table->json('items');
            $table->unsignedBigInteger('total_cents');
            $table->unsignedInteger('revision')->default(1);
            $table->timestamp('published_at')->nullable();
            $table->timestamp('voided_at')->nullable();
            $table->timestamps();
            $table->softDeletes();
            $table->foreignId('deleted_by')->nullable()->constrained('users')->nullOnDelete();
            $table->index(['customer_account_id', 'deleted_at', 'status', 'id'], 'sales_docs_customer_scope');
            $table->index(['deleted_at', 'id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('sales_documents');
    }
};
