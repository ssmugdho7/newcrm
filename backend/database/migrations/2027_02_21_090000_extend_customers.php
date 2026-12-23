<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * What legacy customers kept besides the name and addresses: a website, home or business, active or not, and the
 * main contact. Also when each person last signed in. Only adds empty columns.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('customer_accounts', function (Blueprint $table): void {
            $table->string('website', 255)->nullable();
            // "home" or "business". Empty when nobody has said.
            $table->string('kind', 10)->nullable();
            $table->timestamp('disabled_at')->nullable();
            // Empty means the first contact.
            $table->foreignId('primary_contact_id')->nullable()->constrained('users')->nullOnDelete();
        });
        Schema::table('users', fn (Blueprint $table) => $table->timestamp('last_login_at')->nullable());
    }

    public function down(): void
    {
        Schema::table('users', fn (Blueprint $table) => $table->dropColumn('last_login_at'));
        Schema::table('customer_accounts', function (Blueprint $table): void {
            $table->dropConstrainedForeignId('primary_contact_id');
            $table->dropColumn(['website', 'kind', 'disabled_at']);
        });
    }
};
