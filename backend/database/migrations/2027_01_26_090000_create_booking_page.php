<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * The public booking page (legacy Appointly): services customers can book,
 * who offers them, opening hours and the page's own settings. Online bookings
 * are appointments with status "requested" until staff confirm them.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('booking_services', function (Blueprint $table): void {
            $table->id();
            $table->string('name', 150);
            $table->text('description')->nullable();
            $table->unsignedSmallInteger('duration_minutes')->default(60);
            $table->unsignedSmallInteger('buffer_before')->default(0);
            $table->unsignedSmallInteger('buffer_after')->default(0);
            // Shown on the page only. Nobody pays when booking.
            $table->unsignedInteger('price_cents')->nullable();
            $table->boolean('is_active')->default(true);
            $table->unsignedSmallInteger('sort_order')->default(0);
            $table->timestamps();
        });

        Schema::create('booking_service_staff', function (Blueprint $table): void {
            $table->foreignId('booking_service_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->primary(['booking_service_id', 'user_id']);
        });

        // Company hours have no user. A staff member's row for a day replaces the company day;
        // with no row they follow the company. weekday is ISO: 1 = Monday … 7 = Sunday.
        Schema::create('booking_hours', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('user_id')->nullable()->constrained()->cascadeOnDelete();
            $table->unsignedTinyInteger('weekday');
            $table->boolean('is_open')->default(true);
            $table->char('opens_at', 5)->default('08:00');
            $table->char('closes_at', 5)->default('17:00');
            $table->index(['user_id', 'weekday']);
        });

        Schema::create('booking_page_settings', function (Blueprint $table): void {
            $table->id();
            $table->boolean('is_enabled')->default(false);
            $table->text('intro')->nullable();
            $table->unsignedSmallInteger('days_ahead')->default(60);
            $table->unsignedSmallInteger('min_notice_hours')->default(2);
            $table->text('blocked_days')->nullable();
            $table->timestamps();
        });

        Schema::table('appointments', function (Blueprint $table): void {
            $table->foreignId('booking_service_id')->nullable()->constrained()->nullOnDelete();
            $table->boolean('booked_online')->default(false);
            $table->string('contact_name', 190)->nullable();
            $table->string('contact_email', 254)->nullable();
            $table->string('contact_phone', 50)->nullable();
            // The customer's private link to see or cancel the booking (also the legacy 32-character hash).
            $table->string('public_key', 64)->nullable()->unique();
        });
    }

    public function down(): void
    {
        Schema::table('appointments', function (Blueprint $table): void {
            $table->dropConstrainedForeignId('booking_service_id');
            $table->dropUnique(['public_key']);
            $table->dropColumn(['booked_online', 'contact_name', 'contact_email', 'contact_phone', 'public_key']);
        });
        Schema::dropIfExists('booking_page_settings');
        Schema::dropIfExists('booking_hours');
        Schema::dropIfExists('booking_service_staff');
        Schema::dropIfExists('booking_services');
    }
};
