<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            // Staff: email copies of bell notices. Contacts: emails about documents and tickets.
            $table->boolean('email_notifications')->default(true);
        });

        Schema::table('sales_documents', function (Blueprint $table) {
            $table->timestamp('last_emailed_at')->nullable();
            $table->timestamp('last_reminded_at')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('sales_documents', function (Blueprint $table) {
            $table->dropColumn(['last_emailed_at', 'last_reminded_at']);
        });
        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn('email_notifications');
        });
    }
};
