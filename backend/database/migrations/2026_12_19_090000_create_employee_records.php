<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Employment and pay details for staff. Tax ID, bank and home address are encrypted at rest.
        Schema::create('employee_records', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('user_id')->unique()->constrained()->cascadeOnDelete();
            $table->string('job_title', 120)->nullable();
            $table->string('employment_type', 16)->default('employee');
            $table->string('pay_type', 10)->default('hourly');
            $table->unsignedBigInteger('pay_rate_cents')->nullable();
            $table->date('start_date')->nullable();
            $table->date('end_date')->nullable();
            $table->string('phone', 50)->nullable();
            $table->string('emergency_contact', 200)->nullable();
            $table->text('address')->nullable();
            $table->text('tax_id')->nullable();
            $table->text('bank_name')->nullable();
            $table->text('bank_routing')->nullable();
            $table->text('bank_account')->nullable();
            $table->text('notes')->nullable();
            $table->unsignedInteger('revision')->default(1);
            $table->timestamps();
        });

        // Who looked at a full tax ID or bank account number, and when.
        Schema::create('employee_record_reveals', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('employee_record_id')->constrained()->cascadeOnDelete();
            $table->foreignId('viewer_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('field', 20);
            $table->timestamp('created_at')->useCurrent();
            $table->index(['employee_record_id', 'id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('employee_record_reveals');
        Schema::dropIfExists('employee_records');
    }
};
