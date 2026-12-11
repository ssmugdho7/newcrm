<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /** Half of the legacy checklist items are longer than the 200 characters the form allows. */
    public function up(): void
    {
        Schema::table('task_checklist_items', function (Blueprint $table): void {
            $table->text('body')->change();
        });
    }

    public function down(): void
    {
        // Shortening the column would cut imported items, so it stays as it is.
    }
};
