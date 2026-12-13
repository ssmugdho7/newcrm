<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // "text" (paragraphs of plain text) or "html" (formatted, cleaned by SafeHtml::document on save).
        foreach (['agreements', 'agreement_templates'] as $name) {
            Schema::table($name, function (Blueprint $table) {
                $table->string('content_format', 10)->default('text')->after('content');
            });
        }
    }

    public function down(): void
    {
        foreach (['agreements', 'agreement_templates'] as $name) {
            Schema::table($name, function (Blueprint $table) {
                $table->dropColumn('content_format');
            });
        }
    }
};
