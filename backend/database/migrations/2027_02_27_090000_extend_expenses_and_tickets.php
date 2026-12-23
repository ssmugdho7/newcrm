<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * What legacy expenses and tickets kept and these didn't: the company's own expense categories, a reference, a payment method, the tax in the
 * amount and expenses that repeat; tickets about a project and a service, copies to other people, merging, and
 * tickets from somebody who isn't a customer. Only adds; two ticket columns may now be empty.
 */
return new class extends Migration
{
    /** The categories expenses already have. Their keys stay, so reports and accounting settings keep working. */
    private const CATEGORIES = ['materials' => 'Materials', 'labor' => 'Labor', 'subcontractor' => 'Subcontractors', 'equipment' => 'Equipment rental', 'permits' => 'Permits and fees', 'vehicle' => 'Vehicle and fuel',
        'travel' => 'Travel', 'office' => 'Office', 'marketing' => 'Marketing', 'software' => 'Software', 'other' => 'Other'];

    public function up(): void
    {
        Schema::create('expense_categories', function (Blueprint $table): void {
            $table->id();
            // What expenses.category holds. It never changes, so renaming a category touches no expense.
            $table->string('key', 30)->unique();
            $table->string('name', 80)->unique();
            $table->unsignedSmallInteger('position')->default(0);
            $table->timestamps();
        });
        foreach (array_keys(self::CATEGORIES) as $position => $key) {
            DB::table('expense_categories')->insert(['key' => $key, 'name' => self::CATEGORIES[$key], 'position' => $position + 1, 'created_at' => now(), 'updated_at' => now()]);
        }

        Schema::table('expenses', function (Blueprint $table): void {
            $table->string('reference', 100)->nullable();
            $table->string('payment_method', 20)->nullable();
            // A copy of the rates, and the part of amount_cents that is tax.
            $table->json('taxes')->nullable();
            $table->unsignedBigInteger('tax_cents')->default(0);
            $table->unsignedSmallInteger('repeat_every')->nullable();
            $table->string('repeat_unit', 10)->nullable();
            $table->unsignedSmallInteger('repeat_cycles')->nullable();
            $table->unsignedSmallInteger('repeat_count')->default(0);
            $table->date('next_repeat_on')->nullable();
            // Each repeat also starts a draft invoice for the customer.
            $table->boolean('repeat_invoice')->default(false);
            $table->foreignId('recurring_parent_id')->nullable()->constrained('expenses')->nullOnDelete();
        });

        Schema::create('support_services', function (Blueprint $table): void {
            $table->id();
            $table->string('name', 80)->unique();
            $table->timestamps();
        });
        Schema::table('support_tickets', function (Blueprint $table): void {
            $table->unsignedBigInteger('customer_account_id')->nullable()->change();
            $table->unsignedBigInteger('contact_id')->nullable()->change();
        });
        Schema::table('support_tickets', function (Blueprint $table): void {
            $table->string('guest_name', 120)->nullable();
            $table->string('guest_email')->nullable();
            $table->json('cc')->nullable();
            $table->foreignId('project_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('support_service_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('merged_into_id')->nullable()->constrained('support_tickets')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('support_tickets', function (Blueprint $table): void {
            $table->dropConstrainedForeignId('merged_into_id');
            $table->dropConstrainedForeignId('support_service_id');
            $table->dropConstrainedForeignId('project_id');
            $table->dropColumn(['guest_name', 'guest_email', 'cc']);
        });
        Schema::dropIfExists('support_services');
        Schema::table('expenses', function (Blueprint $table): void {
            $table->dropConstrainedForeignId('recurring_parent_id');
            $table->dropColumn(['reference', 'payment_method', 'taxes', 'tax_cents', 'repeat_every', 'repeat_unit', 'repeat_cycles', 'repeat_count', 'next_repeat_on', 'repeat_invoice']);
        });
        Schema::dropIfExists('expense_categories');
    }
};
