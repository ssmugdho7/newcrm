<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('customer_accounts', function (Blueprint $table) {
            $table->id();
            $table->string('name');
            $table->timestamps();
        });

        Schema::table('users', function (Blueprint $table) {
            $table->enum('role', ['admin', 'staff', 'customer'])->default('customer')->index();
            $table->foreignId('customer_account_id')->nullable()->constrained()->restrictOnDelete();
        });

        Schema::create('leads', function (Blueprint $table) {
            $table->id();
            $table->foreignId('created_by')->constrained('users')->restrictOnDelete();
            $table->string('name');
            $table->string('email')->nullable();
            $table->string('phone', 50)->nullable();
            $table->enum('status', ['new', 'contacted', 'qualified', 'won', 'lost']);
            $table->enum('source', ['referral', 'website', 'phone', 'other']);
            $table->timestamps();
            $table->index(['status', 'id']);
        });

        Schema::create('lead_assignments', function (Blueprint $table) {
            $table->foreignId('lead_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->primary(['lead_id', 'user_id']);
            $table->index(['user_id', 'lead_id']);
        });

        Schema::create('projects', function (Blueprint $table) {
            $table->id();
            $table->foreignId('customer_account_id')->constrained()->restrictOnDelete();
            $table->string('name');
            $table->enum('status', ['planning', 'in_progress', 'completed']);
            $table->text('summary');
            $table->timestamps();
            $table->index(['customer_account_id', 'updated_at', 'id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('projects');
        Schema::dropIfExists('lead_assignments');
        Schema::dropIfExists('leads');

        Schema::table('users', function (Blueprint $table) {
            $table->dropConstrainedForeignId('customer_account_id');
            $table->dropColumn('role');
        });

        Schema::dropIfExists('customer_accounts');
    }
};
