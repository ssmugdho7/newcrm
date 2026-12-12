<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // A discount given as a percentage (basis points, 1000 = 10%). Null means a fixed amount in discount_cents.
        Schema::table('sales_documents', function (Blueprint $table) {
            $table->unsignedSmallInteger('discount_percent_bp')->nullable()->after('discount_cents');
        });
    }

    public function down(): void
    {
        Schema::table('sales_documents', function (Blueprint $table) {
            $table->dropColumn('discount_percent_bp');
        });
    }
};
