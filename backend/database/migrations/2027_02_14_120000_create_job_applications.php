<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // People who apply for a job through the public form (legacy Recruitment candidates).
        Schema::create('job_applications', function (Blueprint $table): void {
            $table->id();
            $table->string('first_name', 100);
            $table->string('last_name', 100)->nullable();
            $table->string('email', 254);
            $table->string('phone', 50);
            $table->string('address', 300)->nullable();
            $table->string('position', 100);
            $table->string('experience', 50)->nullable();
            $table->date('available_on')->nullable();
            $table->string('employment_type', 50)->nullable();
            $table->string('education', 100)->nullable();
            $table->text('skills'); // JSON list
            $table->text('answers'); // JSON: screening questions and the answers given
            $table->text('about')->nullable();
            $table->string('reference', 200)->nullable();
            $table->string('emergency_contact', 200)->nullable();
            $table->string('signed_name', 200)->nullable();
            $table->dateTime('signed_at')->nullable();
            $table->string('signed_ip', 45)->nullable();
            $table->text('assessments')->nullable(); // JSON: scores from the old CRM's tests
            $table->string('status', 20)->default('new');
            $table->unsignedTinyInteger('rating')->nullable();
            $table->text('staff_notes')->nullable();
            $table->foreignId('reviewed_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->index(['status', 'created_at']);
            $table->index('email');
        });
        Schema::create('job_application_files', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('job_application_id')->constrained()->cascadeOnDelete();
            $table->string('kind', 20); // resume or license
            $table->string('name', 180);
            $table->uuid('blob_id')->unique();
            $table->unsignedInteger('size');
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('job_application_files');
        Schema::dropIfExists('job_applications');
    }
};
