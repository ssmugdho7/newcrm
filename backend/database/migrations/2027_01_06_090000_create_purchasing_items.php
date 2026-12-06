<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Materials and services the company buys, with what they usually cost, to fill purchase order lines.
        Schema::create('purchasing_items', function (Blueprint $table): void {
            $table->id();
            $table->string('code', 60)->nullable();
            $table->string('name', 180);
            $table->text('description')->nullable();
            $table->string('category', 80)->nullable();
            $table->string('unit', 30)->nullable();
            $table->unsignedBigInteger('cost_cents')->default(0);
            $table->foreignId('vendor_id')->nullable()->constrained()->nullOnDelete();
            $table->boolean('active')->default(true);
            $table->foreignId('created_by')->constrained('users')->restrictOnDelete();
            $table->timestamps();
            $table->index(['active', 'name']);
            $table->index('category');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('purchasing_items');
    }
};
