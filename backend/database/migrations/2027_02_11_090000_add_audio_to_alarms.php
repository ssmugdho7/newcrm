<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('alarms', function (Blueprint $table) {
            // An uploaded sound (sound = custom), such as the old CRM's spoken alarm clips.
            $table->string('audio_path', 255)->nullable()->after('sound');
            $table->string('audio_name', 120)->nullable()->after('audio_path');
        });
    }

    public function down(): void
    {
        Schema::table('alarms', function (Blueprint $table) {
            $table->dropColumn(['audio_path', 'audio_name']);
        });
    }
};
