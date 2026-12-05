<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Lead statuses and sources become editable lists (legacy tblleads_status / tblleads_sources)
 * instead of fixed enums, and leads gain the legacy detail fields, notes and custom field values.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('lead_statuses', function (Blueprint $table) {
            $table->id();
            $table->string('key', 40)->unique();
            $table->string('name', 80);
            $table->string('color', 7)->default('#64748b');
            $table->unsignedSmallInteger('position')->default(0);
            // open, won or lost. Won and lost drive conversion and the dashboard.
            $table->string('outcome', 8)->default('open');
            $table->timestamps();
        });

        Schema::create('lead_sources', function (Blueprint $table) {
            $table->id();
            $table->string('key', 40)->unique();
            $table->string('name', 80);
            $table->unsignedSmallInteger('position')->default(0);
            $table->timestamps();
        });

        $now = now();
        DB::table('lead_statuses')->insert([
            ['key' => 'new', 'name' => 'New', 'color' => '#2563eb', 'position' => 1, 'outcome' => 'open', 'created_at' => $now, 'updated_at' => $now],
            ['key' => 'contacted', 'name' => 'Contacted', 'color' => '#7c3aed', 'position' => 2, 'outcome' => 'open', 'created_at' => $now, 'updated_at' => $now],
            ['key' => 'qualified', 'name' => 'Qualified', 'color' => '#d97706', 'position' => 3, 'outcome' => 'open', 'created_at' => $now, 'updated_at' => $now],
            ['key' => 'won', 'name' => 'Won', 'color' => '#16a34a', 'position' => 4, 'outcome' => 'won', 'created_at' => $now, 'updated_at' => $now],
            ['key' => 'lost', 'name' => 'Lost', 'color' => '#dc2626', 'position' => 5, 'outcome' => 'lost', 'created_at' => $now, 'updated_at' => $now],
        ]);
        DB::table('lead_sources')->insert([
            ['key' => 'referral', 'name' => 'Referral', 'position' => 1, 'created_at' => $now, 'updated_at' => $now],
            ['key' => 'website', 'name' => 'Website', 'position' => 2, 'created_at' => $now, 'updated_at' => $now],
            ['key' => 'phone', 'name' => 'Phone', 'position' => 3, 'created_at' => $now, 'updated_at' => $now],
            ['key' => 'other', 'name' => 'Other', 'position' => 4, 'created_at' => $now, 'updated_at' => $now],
        ]);

        Schema::table('leads', function (Blueprint $table) {
            $table->string('status', 40)->change();
            $table->string('source', 40)->change();
        });

        Schema::table('leads', function (Blueprint $table) {
            $table->string('company', 200)->nullable();
            $table->string('title', 100)->nullable();
            $table->string('website', 255)->nullable();
            $table->text('address')->nullable();
            $table->string('city', 100)->nullable();
            $table->string('state', 100)->nullable();
            $table->string('zip', 20)->nullable();
            $table->string('country', 100)->nullable();
            $table->text('description')->nullable();
            $table->unsignedBigInteger('value_cents')->nullable();
            $table->json('tags')->nullable();
            // Label => value pairs carried over from legacy custom fields.
            $table->json('custom_fields')->nullable();
            // Public leads are visible to every staff member, as in the legacy CRM.
            $table->boolean('is_public')->default(false);
            $table->timestamp('last_contacted_at')->nullable();
        });

        Schema::create('lead_notes', function (Blueprint $table) {
            $table->id();
            $table->foreignId('lead_id')->constrained()->cascadeOnDelete();
            $table->foreignId('author_id')->nullable()->constrained('users')->nullOnDelete();
            $table->text('body');
            $table->timestamps();
            $table->index(['lead_id', 'id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('lead_notes');
        Schema::table('leads', function (Blueprint $table) {
            $table->dropColumn(['company', 'title', 'website', 'address', 'city', 'state', 'zip', 'country',
                'description', 'value_cents', 'tags', 'custom_fields', 'is_public', 'last_contacted_at']);
        });
        Schema::dropIfExists('lead_sources');
        Schema::dropIfExists('lead_statuses');
    }
};
