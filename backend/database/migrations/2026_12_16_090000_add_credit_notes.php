<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // A credit note is a sales document (kind credit_note). Using it on an invoice records a
        // payment with method "credit" that points back to the credit note.
        Schema::table('sales_payments', function (Blueprint $table): void {
            $table->foreignId('credit_note_id')->nullable()->constrained('sales_documents')->restrictOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('sales_payments', function (Blueprint $table): void {
            $table->dropConstrainedForeignId('credit_note_id');
        });
    }
};
