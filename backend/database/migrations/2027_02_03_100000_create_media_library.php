<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Staff media library (legacy Media): folders, with who may see them set on each top-level folder.
        Schema::create('media_folders', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('parent_id')->nullable()->constrained('media_folders')->restrictOnDelete();
            $table->string('name', 120);
            // private (owner and administrators), team (all staff) or public (all staff, and files have a public link).
            // Only top-level folders carry it; subfolders follow their top-level folder.
            $table->string('visibility', 10)->nullable();
            $table->foreignId('owner_id')->constrained('users')->restrictOnDelete();
            $table->timestamps();
            $table->index(['parent_id', 'name']);
        });

        Schema::create('media_files', function (Blueprint $table): void {
            $table->id();
            // No folder: the uploader's own files, private to them and administrators.
            $table->foreignId('folder_id')->nullable()->constrained('media_folders')->nullOnDelete();
            $table->string('name', 180);
            $table->uuid('blob_id')->unique();
            $table->string('mime', 100);
            $table->unsignedBigInteger('size');
            $table->char('public_key', 40)->unique();
            $table->foreignId('uploaded_by')->constrained('users')->restrictOnDelete();
            $table->foreignId('deleted_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->softDeletes();
            $table->index(['folder_id', 'name']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('media_files');
        Schema::dropIfExists('media_folders');
    }
};
