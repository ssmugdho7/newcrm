<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Knowledge base (legacy tblknowledge_base_groups and tblknowledge_base): groups of help articles. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('knowledge_base_groups', function (Blueprint $table) {
            $table->id();
            $table->string('name', 150);
            $table->string('slug', 160)->unique();
            $table->text('description')->nullable();
            $table->string('color', 7)->nullable();
            $table->unsignedInteger('position')->default(0);
            $table->boolean('active')->default(true);
            $table->timestamps();
            $table->index(['active', 'position'], 'kb_groups_active_position');
        });

        Schema::create('knowledge_base_articles', function (Blueprint $table) {
            $table->id();
            $table->foreignId('knowledge_base_group_id')->constrained()->restrictOnDelete();
            $table->string('subject', 191);
            $table->string('slug', 191)->unique();
            $table->mediumText('body');
            $table->boolean('active')->default(true);
            $table->boolean('staff_only')->default(false);
            $table->unsignedInteger('position')->default(0);
            $table->unsignedInteger('views')->default(0);
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('updated_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->index(['knowledge_base_group_id', 'active', 'staff_only', 'position'], 'kb_articles_group_visible_position');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('knowledge_base_articles');
        Schema::dropIfExists('knowledge_base_groups');
    }
};
