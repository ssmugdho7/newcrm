<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Staff-only labels on customers, projects, tasks, sales documents, agreements and tickets. Leads keep theirs in leads.tags.
        Schema::create('record_tags', function (Blueprint $table) {
            $table->id();
            $table->string('record_type', 20);
            $table->unsignedBigInteger('record_id');
            $table->string('tag', 40);
            $table->timestamp('created_at')->nullable();
            $table->unique(['record_type', 'record_id', 'tag']);
            $table->index(['record_type', 'tag']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('record_tags');
    }
};
