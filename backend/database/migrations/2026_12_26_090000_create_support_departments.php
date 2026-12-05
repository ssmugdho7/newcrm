<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Support departments (legacy tbldepartments): staff members, and a department on each ticket. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('support_departments', function (Blueprint $table) {
            $table->id();
            $table->string('name', 80);
            $table->string('email', 254)->nullable();
            $table->boolean('hidden_from_customers')->default(false);
            $table->timestamps();
        });

        Schema::create('support_department_user', function (Blueprint $table) {
            $table->foreignId('support_department_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->primary(['support_department_id', 'user_id']);
            $table->index('user_id');
        });

        Schema::table('support_tickets', function (Blueprint $table) {
            $table->foreignId('support_department_id')->nullable()->after('assigned_to')->constrained()->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('support_tickets', function (Blueprint $table) {
            $table->dropConstrainedForeignId('support_department_id');
        });
        Schema::dropIfExists('support_department_user');
        Schema::dropIfExists('support_departments');
    }
};
