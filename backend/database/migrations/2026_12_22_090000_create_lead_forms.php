<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('lead_forms', function (Blueprint $table) {
            $table->id();
            // Public key in the form's link. Imported forms keep their legacy key.
            $table->string('form_key', 64)->unique();
            $table->string('name', 120);
            $table->string('source', 80);
            $table->string('status', 80);
            $table->foreignId('assigned_to')->nullable()->constrained('users')->nullOnDelete();
            // List of {name, required} for the optional lead fields the form asks for.
            $table->json('fields');
            $table->string('submit_label', 60)->default('Send');
            $table->string('success_message', 500)->default('Thank you. We will be in touch soon.');
            $table->boolean('notify')->default(true);
            $table->boolean('allow_duplicates')->default(true);
            $table->boolean('is_active')->default(true);
            $table->unsignedInteger('submissions')->default(0);
            $table->foreignId('created_by')->constrained('users')->restrictOnDelete();
            $table->timestamps();
        });
        Schema::table('leads', function (Blueprint $table) {
            $table->foreignId('lead_form_id')->nullable()->after('source')->constrained('lead_forms')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('leads', function (Blueprint $table) {
            $table->dropConstrainedForeignId('lead_form_id');
        });
        Schema::dropIfExists('lead_forms');
    }
};
