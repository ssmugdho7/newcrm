<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Append-only history of leads and sales documents (projects keep theirs in project_activities).
        Schema::create('record_activities', function (Blueprint $table) {
            $table->id();
            $table->string('record_type', 20);
            $table->unsignedBigInteger('record_id');
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            // Who did it when it wasn't a staff member here: "Automatic", "Customer", or a legacy name.
            $table->string('actor_name', 100)->nullable();
            $table->string('action', 60);
            $table->string('summary', 300);
            $table->timestamp('created_at')->nullable();
            $table->index(['record_type', 'record_id', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('record_activities');
    }
};
