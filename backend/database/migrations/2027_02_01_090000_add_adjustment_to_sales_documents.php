<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // A signed amount added after tax (legacy "Adjustment"), for rounding or a one-off credit or charge.
        Schema::table('sales_documents', function (Blueprint $table): void {
            $table->bigInteger('adjustment_cents')->default(0)->after('tax_cents');
        });
    }

    public function down(): void
    {
        Schema::table('sales_documents', function (Blueprint $table): void {
            $table->dropColumn('adjustment_cents');
        });
    }
};
