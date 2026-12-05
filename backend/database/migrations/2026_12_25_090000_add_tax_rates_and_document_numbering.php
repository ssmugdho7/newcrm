<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Named tax rates for estimate and invoice lines, and per-kind document numbering
 * (prefix, next number, padding and format) like the legacy CRM's finance settings.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('tax_rates', function (Blueprint $table) {
            $table->id();
            $table->string('name', 60);
            // Percent with up to three decimals, stored in thousandths (8.875% = 8875).
            $table->unsignedInteger('rate_milli');
            $table->timestamp('archived_at')->nullable();
            $table->timestamps();
        });

        Schema::create('document_number_sequences', function (Blueprint $table) {
            $table->string('kind', 12)->primary();
            $table->string('prefix', 20)->default('');
            $table->unsignedBigInteger('next_number')->default(1);
            $table->unsignedTinyInteger('padding')->default(6);
            $table->string('format', 16)->default('number');
            $table->timestamps();
        });

        $prefixes = ['estimate' => 'EST-', 'invoice' => 'INV-', 'credit_note' => 'CN-'];
        $now = now();
        foreach ($prefixes as $kind => $prefix) {
            // Documents made before this change showed {prefix}{id}. Save that as their number so it never changes.
            DB::table('sales_documents')->where('kind', $kind)->whereNull('number')->orderBy('id')->select('id')
                ->chunkById(500, function ($rows) use ($prefix): void {
                    foreach ($rows as $row) {
                        DB::table('sales_documents')->where('id', $row->id)->update(['number' => $prefix.str_pad((string) $row->id, 6, '0', STR_PAD_LEFT)]);
                    }
                });
            DB::table('document_number_sequences')->insert([
                'kind' => $kind, 'prefix' => $prefix, 'padding' => 6, 'format' => 'number',
                'next_number' => ((int) DB::table('sales_documents')->max('id')) + 1,
                'created_at' => $now, 'updated_at' => $now,
            ]);
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('document_number_sequences');
        Schema::dropIfExists('tax_rates');
    }
};
