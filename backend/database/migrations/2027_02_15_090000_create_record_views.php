<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /** When customers opened their invoices, estimates, contracts and proposals (the legacy views_tracking). */
    public function up(): void
    {
        Schema::create('record_views', function (Blueprint $table): void {
            $table->id();
            $table->string('record_type', 20);
            $table->unsignedBigInteger('record_id');
            $table->string('via', 10)->nullable(); // link, portal, or null for the old CRM's rows
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->timestamp('viewed_at')->useCurrent();
            $table->index(['record_type', 'record_id', 'viewed_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('record_views');
    }
};
