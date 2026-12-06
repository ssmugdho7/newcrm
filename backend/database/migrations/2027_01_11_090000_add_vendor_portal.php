<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // A private portal link per vendor: their orders, subcontracts, bills and documents, without an account.
        Schema::table('vendors', function (Blueprint $table): void {
            $table->string('portal_hash', 64)->nullable();
            $table->timestamp('portal_emailed_at')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('vendors', function (Blueprint $table): void {
            $table->dropColumn(['portal_hash', 'portal_emailed_at']);
        });
    }
};
