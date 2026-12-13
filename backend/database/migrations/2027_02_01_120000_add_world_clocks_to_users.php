<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // The cities a staff member keeps on their World clocks widget (legacy bottom bar clocks).
        Schema::table('users', function (Blueprint $table): void {
            $table->json('world_clocks')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table): void {
            $table->dropColumn('world_clocks');
        });
    }
};
