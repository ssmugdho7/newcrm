<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Lead intake channels: a lead form can be a public web form or a Facebook lead ads route.
        Schema::table('lead_forms', function (Blueprint $table): void {
            $table->string('channel', 20)->default('web');
            $table->string('facebook_form_id', 40)->nullable();
        });
        // The outside id a lead came in with (for example facebook:{leadgen id}), so a resent webhook never adds it twice.
        Schema::table('leads', function (Blueprint $table): void {
            $table->string('external_id', 120)->nullable()->unique();
        });
    }

    public function down(): void
    {
        Schema::table('leads', function (Blueprint $table): void {
            $table->dropUnique(['external_id']);
            $table->dropColumn('external_id');
        });
        Schema::table('lead_forms', function (Blueprint $table): void {
            $table->dropColumn(['channel', 'facebook_form_id']);
        });
    }
};
