<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // The online store (legacy "Online Customer Shopping"): services customers order from the portal.
        Schema::create('store_products', function (Blueprint $table): void {
            $table->id();
            $table->string('name', 180);
            $table->string('category', 120)->nullable();
            $table->text('description')->nullable();
            $table->string('unit', 40)->nullable();
            $table->unsignedInteger('price_cents');
            $table->unsignedInteger('sale_price_cents')->nullable();
            $table->date('sale_ends_on')->nullable();
            $table->uuid('image_blob')->nullable();
            $table->boolean('active')->default(true);
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->index(['active', 'category']);
        });
        // Each order is also an invoice; this keeps what was ordered and who ordered it.
        Schema::create('store_orders', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('sales_document_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('customer_account_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->text('items'); // JSON: product_id, name, quantity, unit_cents
            $table->unsignedBigInteger('total_cents');
            $table->timestamps();
            $table->index('created_at');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('store_orders');
        Schema::dropIfExists('store_products');
    }
};
