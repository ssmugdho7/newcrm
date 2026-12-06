<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Subcontractors can apply through a public form. Applicants have no staff creator or uploader.
        Schema::table('vendors', function (Blueprint $table): void {
            $table->string('application_status', 12)->nullable();
            $table->timestamp('applied_at')->nullable();
            $table->foreignId('reviewed_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('reviewed_at')->nullable();
            $table->index(['application_status', 'deleted_at']);
        });
        Schema::table('vendors', function (Blueprint $table): void {
            $table->unsignedBigInteger('created_by')->nullable()->change();
        });
        Schema::table('vendor_files', function (Blueprint $table): void {
            $table->unsignedBigInteger('uploaded_by')->nullable()->change();
        });
    }

    public function down(): void
    {
        Schema::table('vendors', function (Blueprint $table): void {
            $table->dropIndex(['application_status', 'deleted_at']);
            $table->dropConstrainedForeignId('reviewed_by');
            $table->dropColumn(['application_status', 'applied_at', 'reviewed_at']);
        });
    }
};
