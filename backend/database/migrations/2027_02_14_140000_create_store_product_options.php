<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Choices that set a product's price, such as "Door size: 2 car garage" (legacy product variations).
        Schema::create('store_product_options', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('store_product_id')->constrained()->cascadeOnDelete();
            $table->string('group_name', 100)->nullable();
            $table->string('label', 150);
            $table->unsignedInteger('price_cents');
            $table->unsignedSmallInteger('sort')->default(0);
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('store_product_options');
    }
};
