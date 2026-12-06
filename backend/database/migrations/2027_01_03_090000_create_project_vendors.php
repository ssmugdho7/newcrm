<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Which subcontractor works on which project, with their trade and scope (legacy Smart Source project links). */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('project_vendors', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('project_id')->constrained()->cascadeOnDelete();
            $table->foreignId('vendor_id')->constrained()->cascadeOnDelete();
            $table->string('trade', 80)->nullable();
            $table->text('scope')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->unique(['project_id', 'vendor_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('project_vendors');
    }
};
