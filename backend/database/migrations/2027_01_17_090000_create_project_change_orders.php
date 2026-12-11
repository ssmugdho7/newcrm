<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Change orders on a project (legacy sc_admin_fixes permit controls page): a draft, then
        // approved with the customer's approval reference, or voided.
        Schema::create('project_change_orders', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('project_id')->constrained()->cascadeOnDelete();
            $table->unsignedInteger('number');
            $table->string('title', 180);
            $table->text('description')->nullable();
            $table->bigInteger('amount_cents')->default(0);
            $table->smallInteger('schedule_days')->nullable();
            $table->string('status', 20)->default('draft');
            $table->string('approval_reference', 120)->nullable();
            $table->timestamp('approved_at')->nullable();
            $table->foreignId('approved_by')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->unsignedInteger('revision')->default(1);
            $table->timestamps();
            $table->unique(['project_id', 'number']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('project_change_orders');
    }
};
