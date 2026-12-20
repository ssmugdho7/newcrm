<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Solar: equipment and utility lists, roof analyses (sizing, price, savings), proposals and their comments. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('solar_equipment', function (Blueprint $table) {
            $table->id();
            $table->string('kind', 20)->default('panel');
            $table->string('manufacturer', 120);
            $table->string('model', 191);
            $table->decimal('watts', 10, 2)->nullable();
            $table->unsignedTinyInteger('warranty_years')->nullable();
            $table->unsignedBigInteger('cost_cents')->nullable();
            $table->unsignedBigInteger('sale_price_cents')->nullable();
            $table->boolean('active')->default(true);
            $table->unsignedBigInteger('legacy_id')->nullable()->unique();
            $table->timestamps();
            $table->index(['kind', 'active']);
        });

        Schema::create('solar_utilities', function (Blueprint $table) {
            $table->id();
            $table->string('name', 191);
            $table->string('short_name', 80)->nullable();
            $table->string('service_area', 191)->nullable();
            $table->string('website', 191)->nullable();
            $table->boolean('active')->default(true);
            $table->unsignedBigInteger('legacy_id')->nullable()->unique();
            $table->timestamps();
        });

        Schema::create('solar_analyses', function (Blueprint $table) {
            $table->id();
            $table->string('public_token', 64)->unique();
            $table->string('status', 20)->default('draft');
            $table->string('method', 20)->default('google_solar');
            $table->string('source', 20)->default('estimate');
            $table->string('first_name', 100);
            $table->string('last_name', 100)->nullable();
            $table->string('email', 191)->nullable();
            $table->string('phone', 50)->nullable();
            $table->string('address', 255);
            $table->string('city', 100)->nullable();
            $table->string('state', 60)->nullable();
            $table->string('zip', 20)->nullable();
            $table->decimal('latitude', 12, 8)->nullable();
            $table->decimal('longitude', 12, 8)->nullable();
            $table->string('imagery_quality', 20)->nullable();
            $table->foreignId('utility_id')->nullable()->constrained('solar_utilities')->nullOnDelete();
            $table->foreignId('panel_equipment_id')->nullable()->constrained('solar_equipment')->nullOnDelete();
            $table->foreignId('inverter_equipment_id')->nullable()->constrained('solar_equipment')->nullOnDelete();
            $table->decimal('annual_consumption_kwh', 15, 2);
            $table->unsignedBigInteger('average_monthly_bill_cents')->nullable();
            $table->decimal('panel_watts', 10, 2);
            $table->unsignedInteger('panel_count');
            $table->decimal('system_kw', 12, 3);
            $table->decimal('annual_production_kwh', 15, 2);
            $table->decimal('offset_pct', 10, 2);
            $table->unsignedBigInteger('price_cents');
            $table->bigInteger('year1_savings_cents');
            $table->decimal('payback_years', 10, 2)->nullable();
            $table->bigInteger('lifetime_savings_cents');
            // Twelve months of production, use, bills and savings; the loan and environment summaries; the settings used.
            $table->json('monthly');
            $table->json('finance');
            $table->json('environment');
            $table->json('assumptions');
            $table->foreignId('lead_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('customer_account_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->unsignedBigInteger('legacy_id')->nullable()->unique();
            $table->timestamps();
            $table->index('created_at');
        });

        Schema::create('solar_proposals', function (Blueprint $table) {
            $table->id();
            $table->foreignId('solar_analysis_id')->constrained('solar_analyses')->cascadeOnDelete();
            $table->string('title', 191);
            $table->string('status', 20)->default('draft');
            $table->string('public_token', 64)->unique();
            $table->date('expires_on')->nullable();
            $table->timestamp('sent_at')->nullable();
            $table->string('sent_to', 254)->nullable();
            $table->string('accepted_name', 191)->nullable();
            $table->string('accepted_email', 191)->nullable();
            $table->string('accepted_phone', 60)->nullable();
            $table->string('accepted_ip', 64)->nullable();
            $table->string('accepted_user_agent', 255)->nullable();
            $table->timestamp('accepted_at')->nullable();
            $table->timestamp('declined_at')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->unsignedBigInteger('legacy_id')->nullable()->unique();
            $table->timestamps();
        });

        Schema::create('solar_proposal_comments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('solar_proposal_id')->constrained('solar_proposals')->cascadeOnDelete();
            // Null when the customer wrote it on the proposal page.
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->string('author_name', 191);
            $table->string('author_email', 191)->nullable();
            $table->text('body');
            $table->unsignedBigInteger('legacy_id')->nullable()->unique();
            $table->timestamps();
        });

        Schema::table('agreements', function (Blueprint $table) {
            $table->foreignId('solar_analysis_id')->nullable()->constrained('solar_analyses')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('agreements', function (Blueprint $table) {
            $table->dropConstrainedForeignId('solar_analysis_id');
        });
        Schema::dropIfExists('solar_proposal_comments');
        Schema::dropIfExists('solar_proposals');
        Schema::dropIfExists('solar_analyses');
        Schema::dropIfExists('solar_utilities');
        Schema::dropIfExists('solar_equipment');
    }
};
