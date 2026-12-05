<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Subcontractors and suppliers the company buys work or materials from.
        Schema::create('vendors', function (Blueprint $table): void {
            $table->id();
            $table->string('type', 16);
            $table->string('name', 160);
            $table->string('contact_name', 120)->nullable();
            $table->string('email', 254)->nullable();
            $table->string('phone', 50)->nullable();
            $table->string('trade', 80)->nullable();
            $table->string('website', 255)->nullable();
            $table->string('license_number', 80)->nullable();
            $table->date('insurance_expires_on')->nullable();
            $table->text('address')->nullable();
            $table->text('notes')->nullable();
            $table->boolean('active')->default(true);
            $table->foreignId('created_by')->constrained('users')->restrictOnDelete();
            $table->timestamps();
            $table->softDeletes();
            $table->foreignId('deleted_by')->nullable()->constrained('users')->nullOnDelete();
            $table->index(['deleted_at', 'type', 'name']);
        });

        Schema::create('purchase_orders', function (Blueprint $table): void {
            $table->id();
            $table->string('number', 40)->nullable();
            $table->foreignId('vendor_id')->constrained()->restrictOnDelete();
            $table->foreignId('project_id')->nullable()->constrained()->nullOnDelete();
            $table->string('title', 180);
            $table->string('status', 12)->default('draft');
            $table->json('items');
            $table->unsignedBigInteger('total_cents');
            $table->date('ordered_on')->nullable();
            $table->date('expected_on')->nullable();
            $table->date('received_on')->nullable();
            $table->text('notes')->nullable();
            $table->foreignId('expense_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('created_by')->constrained('users')->restrictOnDelete();
            $table->unsignedInteger('revision')->default(1);
            $table->timestamps();
            $table->softDeletes();
            $table->foreignId('deleted_by')->nullable()->constrained('users')->nullOnDelete();
            $table->index(['deleted_at', 'status', 'id']);
            $table->index(['vendor_id', 'deleted_at']);
            $table->index(['project_id', 'deleted_at']);
        });

        // Insurance certificates, W-9s and licences kept on a vendor's record (staff only).
        Schema::create('vendor_files', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('vendor_id')->constrained()->cascadeOnDelete();
            $table->string('name', 180);
            $table->uuid('blob_id')->unique();
            $table->unsignedInteger('size');
            $table->foreignId('uploaded_by')->constrained('users')->restrictOnDelete();
            $table->timestamps();
        });

        Schema::table('expenses', function (Blueprint $table): void {
            $table->foreignId('vendor_id')->nullable()->constrained()->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('expenses', function (Blueprint $table): void {
            $table->dropConstrainedForeignId('vendor_id');
        });
        Schema::dropIfExists('vendor_files');
        Schema::dropIfExists('purchase_orders');
        Schema::dropIfExists('vendors');
    }
};
