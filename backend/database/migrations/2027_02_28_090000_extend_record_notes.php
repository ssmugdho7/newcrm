<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * The legacy Notes module: every note in one list, with a type, a priority, a color, somebody it is for,
 * files and a private link. Notes on leads join the others; lead_notes stays as it was, as a backup.
 */
return new class extends Migration
{
    private const SOURCES = ['customer' => ['Customer', '#3598DB'], 'lead' => ['Lead', '#F28C28'], 'contract' => ['Contract', '#169179'], 'proposal' => ['Proposal', '#0E6F5B'],
        'invoice' => ['Invoice', '#3598DB'], 'estimate' => ['Estimate', '#F28C28'], 'credit_note' => ['Credit note', '#555555'], 'staff' => ['Staff', '#555555'],
        'ticket' => ['Ticket', '#E59A00'], 'project' => ['Project', '#169179'], 'personal_note' => ['Personal note', '#7C3AED']];

    private const TYPES = ['general' => ['General', '#169179'], 'follow_up' => ['Follow up', '#3598DB'], 'internal' => ['Internal', '#555555'], 'important' => ['Important', '#F28C28']];

    public function up(): void
    {
        Schema::table('record_notes', function (Blueprint $table): void {
            $table->string('title', 191)->nullable()->change();
        });
        Schema::table('record_notes', function (Blueprint $table): void {
            // Only for sources somebody added: the rest follows from what the note is about.
            $table->string('source', 60)->nullable()->index();
            // What was written with bold, lists and links. `body` keeps the same words as plain text.
            $table->longText('body_html')->nullable();
            $table->string('kind', 60)->default('general');
            $table->string('priority', 10)->default('medium')->index();
            $table->string('color', 7)->default('#00A651');
            $table->foreignId('assigned_to')->nullable()->constrained('users')->nullOnDelete();
            // "I got in touch with this lead", on lead notes.
            $table->timestamp('contacted_at')->nullable();
            $table->string('public_token', 64)->nullable()->unique();
            $table->unsignedBigInteger('lead_note_id')->nullable()->unique();
            $table->index('created_at');
        });
        DB::table('record_notes')->insertUsing(
            ['subject_type', 'subject_id', 'user_id', 'body', 'contacted_at', 'lead_note_id', 'created_at', 'updated_at'],
            DB::table('lead_notes')->orderBy('id')->selectRaw("'lead', lead_id, author_id, body, contacted_at, id, created_at, updated_at"),
        );
        DB::table('legacy_records')->where('target', 'lead_notes')->whereIn('target_id', DB::table('record_notes')->whereNotNull('lead_note_id')->select('lead_note_id'))->update([
            'target_id' => DB::raw('(select n.id from record_notes n where n.lead_note_id = legacy_records.target_id)'), 'target' => 'record_notes',
        ]);

        Schema::table('customer_files', function (Blueprint $table): void {
            $table->foreignId('record_note_id')->nullable()->constrained()->nullOnDelete();
        });

        Schema::create('note_labels', function (Blueprint $table): void {
            $table->id();
            // source or type
            $table->string('kind', 10);
            $table->string('key', 60);
            $table->string('name', 100);
            $table->string('color', 7);
            $table->unsignedSmallInteger('position')->default(0);
            $table->boolean('active')->default(true);
            // Came with the module: can be switched off, not deleted.
            $table->boolean('system')->default(false);
            $table->timestamps();
            $table->unique(['kind', 'key']);
        });
        foreach (['source' => self::SOURCES, 'type' => self::TYPES] as $kind => $labels) {
            $position = 0;
            foreach ($labels as $key => [$name, $color]) {
                DB::table('note_labels')->insert(['kind' => $kind, 'key' => $key, 'name' => $name, 'color' => $color, 'position' => ++$position, 'system' => true, 'created_at' => now(), 'updated_at' => now()]);
            }
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('note_labels');
        Schema::table('customer_files', function (Blueprint $table): void {
            $table->dropConstrainedForeignId('record_note_id');
        });
        DB::table('legacy_records')->where('source', 'notes')->where('target', 'record_notes')
            ->whereIn('target_id', DB::table('record_notes')->whereNotNull('lead_note_id')->select('id'))
            ->update(['target_id' => DB::raw('(select n.lead_note_id from record_notes n where n.id = legacy_records.target_id)'), 'target' => 'lead_notes']);
        DB::table('record_notes')->whereNotNull('lead_note_id')->delete();
        Schema::table('record_notes', function (Blueprint $table): void {
            $table->dropConstrainedForeignId('assigned_to');
            $table->dropUnique(['public_token']);
            $table->dropUnique(['lead_note_id']);
            $table->dropIndex(['source']);
            $table->dropIndex(['priority']);
            $table->dropIndex(['created_at']);
            $table->dropColumn(['source', 'body_html', 'kind', 'priority', 'color', 'contacted_at', 'public_token', 'lead_note_id']);
        });
    }
};
