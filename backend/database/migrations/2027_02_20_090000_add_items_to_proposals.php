<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * What legacy proposals kept besides the text: line items with taxes and a discount, a date, the person it is
 * assigned to, who it is written to, and how far the talks are. Only adds empty columns.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('agreements', function (Blueprint $table): void {
            // With items, value_cents is their total. Without, it is typed by hand, as on contracts.
            $table->json('items')->nullable();
            $table->bigInteger('subtotal_cents')->default(0);
            $table->bigInteger('discount_cents')->default(0);
            $table->unsignedInteger('discount_percent_bp')->nullable();
            $table->unsignedInteger('tax_basis_points')->default(0);
            $table->bigInteger('tax_cents')->default(0);
            $table->bigInteger('adjustment_cents')->default(0);
            $table->date('proposal_date')->nullable();
            $table->foreignId('assigned_to')->nullable()->constrained('users')->nullOnDelete();
            $table->boolean('allow_comments')->default(true);
            // Where a sent proposal stands before the answer: open (being talked about) or revised.
            $table->string('stage', 10)->nullable();
            // Who it is written to, when that differs from the customer's own details.
            $table->string('to_name', 160)->nullable();
            $table->string('to_email', 254)->nullable();
            $table->string('to_phone', 40)->nullable();
            $table->string('to_address', 500)->nullable();
        });

        // The estimate or invoice made from a proposal.
        Schema::table('sales_documents', fn (Blueprint $table) => $table->foreignId('proposal_id')->nullable()->constrained('agreements')->nullOnDelete());
    }

    public function down(): void
    {
        Schema::table('sales_documents', fn (Blueprint $table) => $table->dropConstrainedForeignId('proposal_id'));
        Schema::table('agreements', function (Blueprint $table): void {
            $table->dropConstrainedForeignId('assigned_to');
            $table->dropColumn(['items', 'subtotal_cents', 'discount_cents', 'discount_percent_bp', 'tax_basis_points', 'tax_cents', 'adjustment_cents', 'proposal_date', 'allow_comments', 'stage', 'to_name', 'to_email', 'to_phone', 'to_address']);
        });
    }
};
