<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('customer_files', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('customer_account_id')->constrained()->restrictOnDelete();
            $table->foreignId('uploaded_by')->constrained('users')->restrictOnDelete();
            $table->string('name', 180);
            $table->uuid('blob_id')->unique();
            $table->unsignedInteger('size');
            $table->boolean('customer_visible')->default(false);
            $table->boolean('customer_upload')->default(false);
            $table->timestamps();
            $table->softDeletes();
            $table->foreignId('deleted_by')->nullable()->constrained('users')->nullOnDelete();
            $table->index(['customer_account_id', 'deleted_at', 'id'], 'crm_file_account_active_idx');
            $table->index(['uploaded_by', 'deleted_at', 'id'], 'crm_file_owner_active_idx');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('customer_files');
    }
};
