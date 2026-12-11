<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Customer groups (legacy tblcustomers_groups / tblcustomer_groups) and account managers
        // (legacy "customer admins", tblcustomer_admins).
        Schema::create('customer_groups', function (Blueprint $table): void {
            $table->id();
            $table->string('name', 100)->unique();
            $table->timestamps();
        });

        Schema::create('customer_group_members', function (Blueprint $table): void {
            $table->foreignId('customer_group_id')->constrained()->cascadeOnDelete();
            $table->foreignId('customer_account_id')->constrained()->cascadeOnDelete();
            $table->primary(['customer_group_id', 'customer_account_id']);
            $table->index('customer_account_id');
        });

        Schema::create('customer_managers', function (Blueprint $table): void {
            $table->foreignId('customer_account_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->dateTime('assigned_at')->nullable();
            $table->primary(['customer_account_id', 'user_id']);
            $table->index('user_id');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('customer_managers');
        Schema::dropIfExists('customer_group_members');
        Schema::dropIfExists('customer_groups');
    }
};
