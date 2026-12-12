<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Reusable contract and proposal text, like the legacy CRM's contract templates (tbltemplates).
        Schema::create('agreement_templates', function (Blueprint $table) {
            $table->id();
            $table->string('kind', 20)->default('contract');
            $table->string('name', 180);
            $table->mediumText('content');
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('updated_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->index(['kind', 'name']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('agreement_templates');
    }
};
