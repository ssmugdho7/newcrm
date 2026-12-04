<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('hosting_connections', function (Blueprint $table): void {
            $table->unsignedTinyInteger('id')->primary();
            $table->string('origin');
            $table->string('username', 32);
            $table->text('token');
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('hosting_connections');
    }
};
