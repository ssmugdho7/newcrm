<?php

namespace Tests\Feature;

use App\Models\Appointment;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/** Saving a record must never move its own stored time (MySQL 5.7 ON UPDATE CURRENT_TIMESTAMP). */
class StoredTimesTest extends TestCase
{
    use RefreshDatabase;

    public function test_updating_a_record_keeps_its_start_time(): void
    {
        $user = User::factory()->create();
        $appointment = new Appointment;
        $appointment->forceFill(['title' => 'Visit', 'starts_at' => '2020-01-02 15:00:00', 'ends_at' => '2020-01-02 16:00:00', 'status' => 'scheduled', 'created_by' => $user->id])->save();
        DB::table('appointments')->where('id', $appointment->id)->update(['status' => 'completed']);
        $this->assertSame('2020-01-02 15:00:00', (string) DB::table('appointments')->where('id', $appointment->id)->value('starts_at'));

        if (DB::connection()->getDriverName() === 'mysql') {
            $extra = DB::table('information_schema.columns')->where('table_schema', DB::connection()->getDatabaseName())
                ->whereIn('table_name', ['time_entries', 'appointments', 'reminders', 'call_logs'])
                ->where('extra', 'like', '%on update%')->pluck('column_name')->all();
            $this->assertSame([], $extra);
        }
    }
}
