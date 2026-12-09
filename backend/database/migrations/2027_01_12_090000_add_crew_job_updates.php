<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Crew jobs (legacy Employee Tracker): a service type on visits, and "on my way", "arrived"
        // and "done" updates that can email the customer.
        Schema::table('appointments', function (Blueprint $table): void {
            $table->string('service_type', 100)->nullable();
            $table->boolean('notify_client')->default(false);
        });

        Schema::create('appointment_updates', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('appointment_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->string('kind', 20);
            $table->unsignedSmallInteger('eta_minutes')->nullable();
            $table->string('note', 500)->nullable();
            $table->unsignedInteger('emailed')->default(0);
            $table->timestamp('created_at')->nullable();
            $table->index(['appointment_id', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('appointment_updates');
        Schema::table('appointments', function (Blueprint $table): void {
            $table->dropColumn(['service_type', 'notify_client']);
        });
    }
};
