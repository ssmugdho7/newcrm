<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Scope of work and start date (legacy "Scope of Work" custom field and start_date), used by
        // the execution schedule and "Create tasks from scope" (legacy sc_admin_fixes scope converter).
        Schema::table('projects', function (Blueprint $table): void {
            $table->date('starts_on')->nullable();
            $table->mediumText('scope_of_work')->nullable();
        });

        // A task made from a "Day N:" heading keeps the heading's key, so running it again only adds missing days.
        Schema::table('tasks', function (Blueprint $table): void {
            $table->char('scope_key', 64)->nullable();
            $table->unique(['project_id', 'scope_key']);
        });
    }

    public function down(): void
    {
        Schema::table('tasks', function (Blueprint $table): void {
            $table->dropUnique(['project_id', 'scope_key']);
            $table->dropColumn('scope_key');
        });
        Schema::table('projects', function (Blueprint $table): void {
            $table->dropColumn(['starts_on', 'scope_of_work']);
        });
    }
};
