<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /** Extra fields an administrator adds to a kind of record, and what staff filled in. Leads keep leads.custom_fields. */
    public function up(): void
    {
        Schema::create('custom_fields', function (Blueprint $table): void {
            $table->id();
            $table->string('record_type', 20);
            $table->string('name', 150);
            $table->string('type', 20);
            $table->json('options')->nullable();
            $table->unsignedInteger('position')->default(0);
            $table->boolean('customer_visible')->default(false);
            // Sensitive values are masked until someone asks for one, and every look is recorded.
            $table->boolean('sensitive')->default(false);
            $table->boolean('hidden')->default(false);
            $table->timestamps();
            $table->index(['record_type', 'position']);
        });

        Schema::create('custom_field_values', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('custom_field_id')->constrained()->cascadeOnDelete();
            $table->unsignedBigInteger('record_id');
            $table->longText('value'); // Encrypted with APP_KEY: some fields hold bank and personal details.
            $table->foreignId('updated_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->unique(['custom_field_id', 'record_id']);
        });

        Schema::create('custom_field_reveals', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('custom_field_id')->constrained()->cascadeOnDelete();
            $table->unsignedBigInteger('record_id');
            $table->foreignId('viewer_id')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('created_at')->useCurrent();
            $table->index(['custom_field_id', 'record_id', 'id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('custom_field_reveals');
        Schema::dropIfExists('custom_field_values');
        Schema::dropIfExists('custom_fields');
    }
};
