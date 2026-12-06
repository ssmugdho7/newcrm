<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Subcontractor contracts and their templates, signed online by the subcontractor (legacy Smart Source). */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('vendor_contract_templates', function (Blueprint $table): void {
            $table->id();
            $table->string('name', 120);
            $table->text('body');
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });

        Schema::create('vendor_contracts', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('vendor_id')->constrained()->restrictOnDelete();
            $table->foreignId('project_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('template_id')->nullable()->constrained('vendor_contract_templates')->nullOnDelete();
            $table->string('title', 180);
            $table->mediumText('body');
            $table->unsignedBigInteger('value_cents')->default(0);
            $table->date('starts_on')->nullable();
            $table->date('ends_on')->nullable();
            $table->string('status', 12)->default('draft');
            $table->string('public_hash', 64)->nullable();
            $table->timestamp('sent_at')->nullable();
            $table->timestamp('last_emailed_at')->nullable();
            $table->string('vendor_signer_name', 120)->nullable();
            $table->string('vendor_signer_email', 254)->nullable();
            $table->string('vendor_signer_ip', 45)->nullable();
            $table->mediumText('vendor_signature')->nullable();
            $table->timestamp('vendor_signed_at')->nullable();
            $table->timestamp('declined_at')->nullable();
            $table->string('company_signer_name', 120)->nullable();
            $table->mediumText('company_signature')->nullable();
            $table->foreignId('company_signed_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('company_signed_at')->nullable();
            $table->unsignedInteger('revision')->default(1);
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->index(['vendor_id', 'status']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('vendor_contracts');
        Schema::dropIfExists('vendor_contract_templates');
    }
};
