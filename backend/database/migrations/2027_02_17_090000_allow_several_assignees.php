<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Support tickets and lead forms can be assigned to several staff. The person each one has now is copied over.
 * The old assigned_to columns stay as they were but nothing reads or writes them any more.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('support_ticket_assignees', function (Blueprint $table): void {
            $table->foreignId('support_ticket_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->primary(['support_ticket_id', 'user_id']);
            $table->index(['user_id', 'support_ticket_id']);
        });
        Schema::create('lead_form_assignees', function (Blueprint $table): void {
            $table->foreignId('lead_form_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->primary(['lead_form_id', 'user_id']);
        });

        DB::table('support_ticket_assignees')->insertUsing(['support_ticket_id', 'user_id'],
            DB::table('support_tickets')->whereNotNull('assigned_to')->select('id', 'assigned_to'));
        DB::table('lead_form_assignees')->insertUsing(['lead_form_id', 'user_id'],
            DB::table('lead_forms')->whereNotNull('assigned_to')->select('id', 'assigned_to'));
    }

    public function down(): void
    {
        Schema::dropIfExists('lead_form_assignees');
        Schema::dropIfExists('support_ticket_assignees');
    }
};
