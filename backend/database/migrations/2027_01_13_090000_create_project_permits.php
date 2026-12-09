<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Permits and inspections (legacy sc_admin_fixes permit controls): a project that needs a
        // permit can't be finished until each permit has passed its final inspection.
        Schema::table('projects', function (Blueprint $table): void {
            $table->boolean('permit_required')->default(false);
        });

        Schema::create('project_permits', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('project_id')->constrained()->cascadeOnDelete();
            $table->string('permit_type', 100);
            $table->string('permit_number', 100)->nullable();
            $table->string('jurisdiction', 191)->nullable();
            $table->string('stage', 20)->default('planned');
            $table->date('applied_on')->nullable();
            $table->date('issued_on')->nullable();
            $table->date('expires_on')->nullable();
            $table->date('final_passed_on')->nullable();
            $table->text('notes')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->unsignedInteger('revision')->default(1);
            $table->timestamps();
            $table->index(['project_id', 'stage']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('project_permits');
        Schema::table('projects', function (Blueprint $table): void {
            $table->dropColumn('permit_required');
        });
    }
};
