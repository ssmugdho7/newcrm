<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Payments customers make online have no staff member who recorded them, and carry the
     * provider's payment ID so a retried request or webhook can't record the same payment twice.
     */
    public function up(): void
    {
        Schema::table('sales_payments', function (Blueprint $table): void {
            $table->foreignId('recorded_by')->nullable()->change();
            $table->string('external_id', 64)->nullable()->unique();
        });
    }

    public function down(): void
    {
        Schema::table('sales_payments', function (Blueprint $table): void {
            $table->dropUnique(['external_id']);
            $table->dropColumn('external_id');
        });
    }
};
