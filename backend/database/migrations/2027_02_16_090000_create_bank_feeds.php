<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Bank feeds: sign-ins to banks through Plaid, the bank and card accounts they (or uploaded
 * statement files) bring in, their transactions, and which journal entries each one matches.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('bank_connections', function (Blueprint $table): void {
            $table->id();
            $table->string('item_id', 100)->unique();
            // Encrypted with APP_KEY; never sent to the browser.
            $table->text('access_token');
            $table->string('institution_name', 150)->nullable();
            // Where the next sync starts, and where the current run of pages started (Plaid may ask to go back there).
            $table->string('cursor', 300)->nullable();
            $table->string('loop_cursor', 300)->nullable();
            // active, needs_login or error
            $table->string('status', 12)->default('active');
            $table->string('problem', 255)->nullable();
            $table->timestamp('synced_at')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });

        // A bank sign-in that was started on Plaid's page and not picked up yet.
        Schema::create('bank_link_sessions', function (Blueprint $table): void {
            $table->id();
            $table->text('link_token');
            // Set when signing in again to a bank that is already connected.
            $table->foreignId('bank_connection_id')->nullable()->constrained()->cascadeOnDelete();
            $table->foreignId('created_by')->constrained('users')->cascadeOnDelete();
            $table->timestamp('expires_at')->nullable();
            $table->timestamps();
        });

        Schema::create('bank_feeds', function (Blueprint $table): void {
            $table->id();
            // Empty for an account whose statements are uploaded as files.
            $table->foreignId('bank_connection_id')->nullable()->constrained()->nullOnDelete();
            $table->string('external_id', 100)->nullable();
            $table->string('name', 150);
            $table->string('mask', 10)->nullable();
            $table->string('kind', 40)->nullable();
            // The bank or credit card account in the chart of accounts. Nothing is brought in until it is chosen.
            $table->foreignId('ledger_account_id')->nullable()->unique()->constrained()->restrictOnDelete();
            $table->date('start_date')->nullable();
            // Signed like the ledger: what a card owes is negative.
            $table->bigInteger('balance_cents')->nullable();
            $table->timestamp('balance_at')->nullable();
            $table->timestamps();
            $table->unique(['bank_connection_id', 'external_id']);
        });

        Schema::create('bank_transactions', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('bank_feed_id')->constrained()->cascadeOnDelete();
            $table->string('external_id', 100);
            // Came from an earlier connection or file: the same transaction arriving again takes this row over.
            $table->boolean('stale')->default(false);
            $table->date('posted_on');
            // Money in is positive, money out (and card purchases) negative.
            $table->bigInteger('amount_cents');
            $table->string('description', 255);
            $table->string('merchant_key', 80);
            $table->string('category', 80)->nullable();
            $table->unsignedInteger('check_number')->nullable();
            // review, matched, added or excluded
            $table->string('status', 10)->default('review');
            // The account chosen when it was added to one account: suggested next time for the same merchant.
            $table->foreignId('category_account_id')->nullable()->constrained('ledger_accounts')->nullOnDelete();
            // What the bank changed after it was sorted: {removed: true} or {posted_on, amount_cents, description}.
            $table->json('bank_change')->nullable();
            $table->string('note', 255)->nullable();
            $table->foreignId('sorted_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('sorted_at')->nullable();
            $table->timestamps();
            $table->unique(['bank_feed_id', 'external_id']);
            $table->index(['bank_feed_id', 'status', 'posted_on']);
            $table->index(['merchant_key', 'status']);
        });

        Schema::create('bank_matches', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('bank_transaction_id')->constrained()->cascadeOnDelete();
            // The journal entry by its record, not its id: entries are rewritten when a record is saved again.
            // Manual entries, which have no record, use their own id.
            $table->string('source_type', 20);
            $table->unsignedBigInteger('source_id');
            $table->foreignId('ledger_account_id')->constrained()->cascadeOnDelete();
            $table->bigInteger('amount_cents');
            $table->unique(['source_type', 'source_id', 'ledger_account_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('bank_matches');
        Schema::dropIfExists('bank_transactions');
        Schema::dropIfExists('bank_feeds');
        Schema::dropIfExists('bank_link_sessions');
        Schema::dropIfExists('bank_connections');
    }
};
