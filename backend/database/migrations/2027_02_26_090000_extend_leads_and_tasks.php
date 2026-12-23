<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * What the legacy leads and tasks had and these didn't: junk leads, a lead's language and when it was assigned, notes that say
 * when the lead was contacted, files on leads and tasks, public tasks, the "testing" status, when a task was finished, what a task is
 * about, checklist items for one person and saved checklist items.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('leads', function (Blueprint $table): void {
            $table->timestamp('junk_at')->nullable();
            $table->timestamp('assigned_at')->nullable();
            $table->string('language', 40)->nullable();
        });
        Schema::table('lead_notes', fn (Blueprint $table) => $table->timestamp('contacted_at')->nullable());

        Schema::table('tasks', function (Blueprint $table): void {
            // A new status shouldn't need a new column type.
            $table->string('status', 20)->default('not_started')->change();
        });
        Schema::table('tasks', function (Blueprint $table): void {
            $table->boolean('is_public')->default(false);
            $table->timestamp('completed_at')->nullable();
            $table->foreignId('support_ticket_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('expense_id')->nullable()->constrained()->nullOnDelete();
        });
        Schema::table('task_checklist_items', fn (Blueprint $table) => $table->foreignId('assigned_to')->nullable()->constrained('users')->nullOnDelete());
        Schema::create('checklist_templates', function (Blueprint $table): void {
            $table->id();
            $table->string('body', 200)->unique();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });

        Schema::table('customer_files', function (Blueprint $table): void {
            $table->foreignId('lead_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('task_id')->nullable()->constrained()->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('customer_files', function (Blueprint $table): void {
            $table->dropConstrainedForeignId('task_id');
            $table->dropConstrainedForeignId('lead_id');
        });
        Schema::dropIfExists('checklist_templates');
        Schema::table('task_checklist_items', fn (Blueprint $table) => $table->dropConstrainedForeignId('assigned_to'));
        Schema::table('tasks', function (Blueprint $table): void {
            $table->dropConstrainedForeignId('expense_id');
            $table->dropConstrainedForeignId('support_ticket_id');
            $table->dropColumn(['is_public', 'completed_at']);
        });
        Schema::table('lead_notes', fn (Blueprint $table) => $table->dropColumn('contacted_at'));
        Schema::table('leads', fn (Blueprint $table) => $table->dropColumn(['junk_at', 'assigned_at', 'language']));
    }
};
