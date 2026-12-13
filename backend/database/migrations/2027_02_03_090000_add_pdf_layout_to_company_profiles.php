<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Paper, type size, heading colour, status, page numbers and footer for every PDF (legacy Settings > PDF).
        Schema::table('company_profiles', function (Blueprint $table): void {
            $table->json('pdf_layout')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('company_profiles', function (Blueprint $table): void {
            $table->dropColumn('pdf_layout');
        });
    }
};
