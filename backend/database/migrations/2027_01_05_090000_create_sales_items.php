<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** The price list (legacy tblitems and tblitems_groups): saved items staff add to estimates and invoices. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('sales_item_groups', function (Blueprint $table) {
            $table->id();
            $table->string('name', 120)->unique();
            $table->timestamps();
        });

        Schema::create('sales_items', function (Blueprint $table) {
            $table->id();
            $table->foreignId('sales_item_group_id')->nullable()->constrained()->nullOnDelete();
            $table->string('description', 200);
            $table->text('long_description')->nullable();
            $table->string('unit', 40)->nullable();
            $table->unsignedInteger('rate_cents')->default(0);
            $table->boolean('active')->default(true);
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->index(['active', 'description'], 'sales_items_active_description');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('sales_items');
        Schema::dropIfExists('sales_item_groups');
    }
};
