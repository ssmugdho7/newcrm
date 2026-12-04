<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('customer_accounts', function (Blueprint $table) {
            $table->string('phone', 50)->nullable();
            $table->text('billing_address')->nullable();
            $table->text('service_address')->nullable();
            $table->foreignId('source_lead_id')->nullable()->unique()->constrained('leads')->restrictOnDelete();
        });

        Schema::table('users', function (Blueprint $table) {
            $table->string('contact_phone', 50)->nullable();
            $table->string('contact_title', 100)->nullable();
            $table->timestamp('portal_access_disabled_at')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn(['contact_phone', 'contact_title', 'portal_access_disabled_at']);
        });

        Schema::table('customer_accounts', function (Blueprint $table) {
            $table->dropConstrainedForeignId('source_lead_id');
            $table->dropColumn(['phone', 'billing_address', 'service_address']);
        });
    }
};
