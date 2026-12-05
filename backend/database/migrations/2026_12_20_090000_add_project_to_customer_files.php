<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // A customer file can belong to one of the account's projects (project attachments).
        Schema::table('customer_files', function (Blueprint $table): void {
            $table->foreignId('project_id')->nullable()->after('customer_account_id')->constrained()->nullOnDelete();
            $table->index(['project_id', 'deleted_at', 'id']);
        });
    }

    public function down(): void
    {
        Schema::table('customer_files', function (Blueprint $table): void {
            $table->dropIndex(['project_id', 'deleted_at', 'id']);
            $table->dropConstrainedForeignId('project_id');
        });
    }
};
