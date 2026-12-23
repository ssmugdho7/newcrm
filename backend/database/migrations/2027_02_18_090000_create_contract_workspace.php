<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * What the legacy contract page kept besides the text: a type, a project, a private description, "hide from
 * customer", "marked as signed", renewals and tasks. Only adds tables and empty columns.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('contract_types', function (Blueprint $table): void {
            $table->id();
            $table->string('name', 100)->unique();
            $table->timestamps();
        });

        Schema::table('agreements', function (Blueprint $table): void {
            $table->foreignId('contract_type_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('project_id')->nullable()->constrained()->nullOnDelete();
            // Staff only, unlike the text the customer reads.
            $table->text('description')->nullable();
            $table->boolean('hidden_from_customer')->default(false);
            // The text as written, with fields such as {client_company}, once the sent copy has them filled in.
            $table->mediumText('source_content')->nullable();
            // Signed on paper: accepted without a drawn signature.
            $table->timestamp('marked_signed_at')->nullable();
            $table->foreignId('marked_signed_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('expiry_alerted_at')->nullable();
            // The initials drawn beside the signature, as a PNG data URL. They also go into the text where its initials boxes were.
            $table->mediumText('initials_image')->nullable();
            $table->index(['kind', 'ends_on']);
        });

        Schema::create('agreement_renewals', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('agreement_id')->constrained()->cascadeOnDelete();
            $table->date('old_starts_on')->nullable();
            $table->date('old_ends_on')->nullable();
            $table->unsignedBigInteger('old_value_cents')->default(0);
            $table->date('new_starts_on')->nullable();
            $table->date('new_ends_on')->nullable();
            $table->unsignedBigInteger('new_value_cents')->default(0);
            $table->boolean('signature_kept')->default(false);
            $table->foreignId('renewed_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });

        Schema::table('tasks', function (Blueprint $table): void {
            $table->foreignId('agreement_id')->nullable()->constrained()->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('tasks', fn (Blueprint $table) => $table->dropConstrainedForeignId('agreement_id'));
        Schema::dropIfExists('agreement_renewals');
        Schema::table('agreements', function (Blueprint $table): void {
            $table->dropIndex(['kind', 'ends_on']);
            $table->dropConstrainedForeignId('contract_type_id');
            $table->dropConstrainedForeignId('project_id');
            $table->dropConstrainedForeignId('marked_signed_by');
            $table->dropColumn(['description', 'hidden_from_customer', 'source_content', 'marked_signed_at', 'expiry_alerted_at', 'initials_image']);
        });
        Schema::dropIfExists('contract_types');
    }
};
