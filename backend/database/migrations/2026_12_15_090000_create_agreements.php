<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Contracts and proposals: text a customer reads, then accepts with a typed name and a signature.
        Schema::create('agreements', function (Blueprint $table): void {
            $table->id();
            $table->string('kind', 12);
            $table->string('number', 40)->nullable();
            $table->foreignId('customer_account_id')->nullable()->constrained()->restrictOnDelete();
            $table->foreignId('lead_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('created_by')->constrained('users')->restrictOnDelete();
            $table->string('title', 180);
            $table->mediumText('content');
            $table->unsignedBigInteger('value_cents')->default(0);
            $table->date('starts_on')->nullable();
            $table->date('ends_on')->nullable();
            $table->date('valid_until')->nullable();
            $table->string('status', 12)->default('draft');
            $table->timestamp('sent_at')->nullable();
            $table->timestamp('accepted_at')->nullable();
            $table->timestamp('declined_at')->nullable();
            $table->timestamp('voided_at')->nullable();
            $table->timestamp('last_emailed_at')->nullable();
            $table->string('signer_name', 120)->nullable();
            $table->string('signer_email', 254)->nullable();
            $table->string('signer_ip', 45)->nullable();
            $table->mediumText('signature')->nullable();
            $table->string('public_hash', 64)->unique();
            $table->unsignedInteger('revision')->default(1);
            $table->timestamps();
            $table->softDeletes();
            $table->foreignId('deleted_by')->nullable()->constrained('users')->nullOnDelete();
            $table->index(['customer_account_id', 'kind', 'status']);
            $table->index(['deleted_at', 'id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('agreements');
    }
};
