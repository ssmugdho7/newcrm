<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // A file shared with some contacts of the account instead of all of them.
        Schema::create('customer_file_contacts', function (Blueprint $table): void {
            $table->foreignId('customer_file_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->primary(['customer_file_id', 'user_id']);
        });
        // A Dropbox or Google Drive link kept among the files: nothing is stored here for it.
        Schema::table('customer_files', function (Blueprint $table): void {
            $table->string('link_url', 2048)->nullable()->after('size');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('customer_file_contacts');
        Schema::table('customer_files', function (Blueprint $table): void {
            $table->dropColumn('link_url');
        });
    }
};
