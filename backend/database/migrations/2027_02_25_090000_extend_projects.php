<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * What legacy projects kept besides a name and a team: the company's own statuses, a deadline, how the work is
 * billed and what it costs, and pins. Tasks get what a timeline and an hourly invoice need. Only adds.
 */
return new class extends Migration
{
    /** The statuses of the legacy CRM, in its order. The phase says what the rest of the CRM makes of each one. */
    private const STATUSES = [
        ['Not Started Yet', 'planning', '#64748b'], ['Lead / Contacted', 'planning', '#0ea5e9'], ['Site Visit Scheduled', 'planning', '#0284c7'],
        ['Site Visit Completed', 'planning', '#0369a1'], ['Drawings Pending', 'planning', '#8b5cf6'], ['Drawings Submitted', 'planning', '#7c3aed'],
        ['Drawings Approved', 'planning', '#6d28d9'], ['Design Discussion', 'planning', '#a855f7'], ['Estimate / Proposal Sent', 'planning', '#d97706'],
        ['Estimate Approved / Contract Signed', 'planning', '#b45309'], ['Permits Pending', 'planning', '#ca8a04'], ['Permits Approved', 'planning', '#a16207'],
        ['Materials Ordered', 'in_progress', '#0d9488'], ['Scheduled / Mobilization', 'in_progress', '#0f766e'], ['Construction Started', 'in_progress', '#2563eb'],
        ['Inspection Scheduled', 'in_progress', '#1d4ed8'], ['Inspection Passed', 'in_progress', '#059669'], ['Final Touch / Finishing', 'in_progress', '#65a30d'],
        ['Walkthrough / Client Review', 'in_progress', '#4d7c0f'], ['On Hold', 'in_progress', '#ea580c'], ['In legal', 'in_progress', '#be123c'],
        ['Completed', 'completed', '#16a34a'], ['Cancelled', 'cancelled', '#dc2626'],
    ];

    public function up(): void
    {
        Schema::create('project_statuses', function (Blueprint $table): void {
            $table->id();
            $table->string('name', 80)->unique();
            // planning, in_progress, completed or cancelled.
            $table->string('phase', 20);
            $table->string('color', 7);
            $table->unsignedSmallInteger('position')->default(0);
            $table->timestamps();
        });
        foreach (self::STATUSES as $position => [$name, $phase, $color]) {
            DB::table('project_statuses')->insert(['name' => $name, 'phase' => $phase, 'color' => $color, 'position' => $position + 1, 'created_at' => now(), 'updated_at' => now()]);
        }

        // It was a fixed list on MySQL, which has no "cancelled".
        Schema::table('projects', fn (Blueprint $table) => $table->string('status', 20)->default('planning')->change());
        Schema::table('projects', function (Blueprint $table): void {
            // Empty until somebody chooses one. "status" always holds the phase.
            $table->foreignId('project_status_id')->nullable()->constrained('project_statuses')->restrictOnDelete();
            $table->date('deadline_on')->nullable();
            $table->date('finished_on')->nullable();
            // fixed, project_hours or task_hours.
            $table->string('billing_type', 20)->default('fixed');
            $table->unsignedBigInteger('cost_cents')->nullable();
            $table->unsignedInteger('rate_cents')->nullable();
            $table->decimal('estimated_hours', 8, 2)->nullable();
            // Empty means worked out from the finished tasks.
            $table->unsignedTinyInteger('progress')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
        });

        Schema::create('project_pins', function (Blueprint $table): void {
            $table->foreignId('project_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->primary(['project_id', 'user_id']);
        });

        Schema::table('project_milestones', function (Blueprint $table): void {
            $table->date('starts_on')->nullable();
            $table->text('description')->nullable();
        });

        Schema::table('tasks', function (Blueprint $table): void {
            $table->date('starts_on')->nullable();
            $table->string('priority', 10)->default('medium');
            $table->foreignId('project_milestone_id')->nullable()->constrained('project_milestones')->nullOnDelete();
            $table->boolean('billable')->default(false);
            $table->unsignedInteger('hourly_rate_cents')->nullable();
        });

        // The invoice that charged for it.
        Schema::table('time_entries', fn (Blueprint $table) => $table->foreignId('billed_document_id')->nullable()->constrained('sales_documents')->nullOnDelete());
        Schema::table('expenses', fn (Blueprint $table) => $table->foreignId('billed_document_id')->nullable()->constrained('sales_documents')->nullOnDelete());
    }

    public function down(): void
    {
        Schema::table('expenses', fn (Blueprint $table) => $table->dropConstrainedForeignId('billed_document_id'));
        Schema::table('time_entries', fn (Blueprint $table) => $table->dropConstrainedForeignId('billed_document_id'));
        Schema::table('tasks', function (Blueprint $table): void {
            $table->dropConstrainedForeignId('project_milestone_id');
            $table->dropColumn(['starts_on', 'priority', 'billable', 'hourly_rate_cents']);
        });
        Schema::table('project_milestones', fn (Blueprint $table) => $table->dropColumn(['starts_on', 'description']));
        Schema::dropIfExists('project_pins');
        Schema::table('projects', function (Blueprint $table): void {
            $table->dropConstrainedForeignId('project_status_id');
            $table->dropConstrainedForeignId('created_by');
            $table->dropColumn(['deadline_on', 'finished_on', 'billing_type', 'cost_cents', 'rate_cents', 'estimated_hours', 'progress']);
        });
        Schema::dropIfExists('project_statuses');
    }
};
