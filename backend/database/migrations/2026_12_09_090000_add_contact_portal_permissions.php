<?php

use App\Support\PortalPermissions;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            // Null means no portal rights. Only customer contacts use it.
            $table->json('portal_permissions')->nullable();
        });

        // Contacts created before per-contact rights could see everything on their account. Keep that.
        DB::table('users')->where('role', 'customer')
            ->update(['portal_permissions' => json_encode(PortalPermissions::keys())]);
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn('portal_permissions');
        });
    }
};
