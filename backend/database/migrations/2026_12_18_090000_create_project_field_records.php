<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Job-site photos, kept private unless staff share one with the customer.
        Schema::create('project_photos', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('project_id')->constrained()->cascadeOnDelete();
            $table->foreignId('task_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('uploaded_by')->constrained('users')->restrictOnDelete();
            $table->string('caption', 200)->nullable();
            $table->uuid('blob_id')->unique();
            $table->string('mime', 20);
            $table->unsignedInteger('size');
            $table->boolean('customer_visible')->default(false);
            $table->timestamps();
            $table->index(['project_id', 'customer_visible', 'id']);
        });

        // Signed sign-offs on a project or one of its tasks. Never edited once signed.
        Schema::create('project_signoffs', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('project_id')->constrained()->cascadeOnDelete();
            $table->foreignId('task_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('signed_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('signer_role', 10);
            $table->string('signed_name', 160);
            $table->text('notes')->nullable();
            $table->mediumText('signature');
            $table->string('signer_ip', 45)->nullable();
            $table->timestamps();
            $table->index(['project_id', 'id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('project_signoffs');
        Schema::dropIfExists('project_photos');
    }
};
