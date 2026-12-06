<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Training manuals (legacy training_manual module: tblwiki_books, tblwiki_articles): books of
 * staff training articles, and customer guides shown in the portal.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('training_books', function (Blueprint $table) {
            $table->id();
            $table->string('name', 191);
            $table->text('description')->nullable();
            $table->boolean('everyone')->default(true);
            $table->boolean('customer_visible')->default(false);
            $table->unsignedInteger('position')->default(0);
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('updated_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->index(['position', 'name']);
        });

        Schema::create('training_book_members', function (Blueprint $table) {
            $table->id();
            $table->foreignId('training_book_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->unique(['training_book_id', 'user_id'], 'training_book_members_unique');
        });

        Schema::create('training_articles', function (Blueprint $table) {
            $table->id();
            $table->foreignId('training_book_id')->constrained()->cascadeOnDelete();
            $table->string('title', 191);
            $table->string('summary', 500)->nullable();
            $table->longText('body');
            $table->boolean('for_customers')->default(false);
            $table->boolean('published')->default(true);
            $table->unsignedInteger('views')->default(0);
            $table->unsignedInteger('position')->default(0);
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('updated_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->index(['training_book_id', 'position', 'id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('training_articles');
        Schema::dropIfExists('training_book_members');
        Schema::dropIfExists('training_books');
    }
};
