<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Emailing an order to the vendor gives it a private link where the vendor confirms they received it.
        Schema::table('purchase_orders', function (Blueprint $table): void {
            $table->string('public_hash', 64)->nullable();
            $table->text('vendor_message')->nullable();
            $table->string('sent_to', 254)->nullable();
            $table->timestamp('last_emailed_at')->nullable();
            $table->timestamp('receipt_confirmed_at')->nullable();
            $table->string('receipt_confirmed_by', 120)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('purchase_orders', function (Blueprint $table): void {
            $table->dropColumn(['public_hash', 'vendor_message', 'sent_to', 'last_emailed_at', 'receipt_confirmed_at', 'receipt_confirmed_by']);
        });
    }
};
