<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CustomerAccount;
use App\Models\User;
use App\Support\Permissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class StaffPersonalDetailsTest extends TestCase
{
    use RefreshDatabase;

    public function test_staff_keep_their_own_details_and_only_hr_sees_everyone_s(): void
    {
        $hr = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::HR_MANAGE]]);
        $crew = User::factory()->create(['role' => UserRole::Staff]);
        $other = User::factory()->create(['role' => UserRole::Staff]);
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        $customer = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => CustomerAccount::factory()->create()->id]);

        $this->as($customer);
        $this->getJson('/api/v1/profile/personal-details')->assertForbidden();
        $this->putJson('/api/v1/profile/personal-details', [])->assertForbidden();

        $this->as($crew);
        $this->getJson('/api/v1/profile/personal-details')->assertOk()->assertJsonPath('data', null);
        $this->putJson('/api/v1/profile/personal-details', [
            'birth_date' => '1990-04-12', 'marital_status' => 'married',
            'children' => [['name' => ' Joselin ', 'birth_date' => '2023-02-10'], ['name' => '', 'birth_date' => null]],
            'facebook_url' => 'facebook.com/cal.crew', 'linkedin_url' => 'https://www.linkedin.com/in/calcrew', 'instagram_url' => '@calcrew',
        ])->assertOk()
            ->assertJsonPath('data.revision', 1)->assertJsonPath('data.birth_date', '1990-04-12')
            ->assertJsonPath('data.children', [['name' => 'Joselin', 'birth_date' => '2023-02-10']])
            ->assertJsonPath('data.facebook_url', 'https://facebook.com/cal.crew')
            ->assertJsonPath('data.instagram_url', 'https://www.instagram.com/calcrew');
        $this->assertStringNotContainsString('Joselin', (string) DB::table('staff_personal_details')->value('children'), 'children are encrypted');

        // Staff can't read a colleague's, and HR routes need hr.manage.
        $this->getJson("/api/v1/team/{$other->id}/personal-details")->assertForbidden();
        $this->putJson("/api/v1/team/{$other->id}/personal-details", ['marital_status' => 'single'])->assertForbidden();

        // Validation: links must be on the network's site, dates sensible, a known status.
        $this->putJson('/api/v1/profile/personal-details', [
            'revision' => 1, 'birth_date' => now()->addDay()->toDateString(), 'marital_status' => 'complicated',
            'children' => [['name' => 'Kid', 'birth_date' => now()->addYear()->toDateString()]],
            'facebook_url' => 'https://evil.example/facebook.com', 'linkedin_url' => 'javascript:alert(1)', 'instagram_url' => 'https://instagram.com.evil.example/x',
        ])->assertUnprocessable()->assertJsonValidationErrors(['birth_date', 'marital_status', 'children.0.birth_date', 'facebook_url', 'linkedin_url', 'instagram_url']);
        $this->putJson('/api/v1/profile/personal-details', ['children' => array_fill(0, 13, ['name' => 'A'])])
            ->assertUnprocessable()->assertJsonValidationErrors('children');

        // HR and administrators see and edit anyone's; a stale save is refused.
        $this->as($hr);
        $this->getJson("/api/v1/team/{$crew->id}/personal-details")->assertOk()->assertJsonPath('data.marital_status', 'married');
        $this->getJson("/api/v1/team/{$customer->id}/personal-details")->assertNotFound();
        $this->putJson("/api/v1/team/{$crew->id}/personal-details", ['revision' => 1, 'marital_status' => 'divorced'])
            ->assertOk()->assertJsonPath('data.revision', 2)->assertJsonPath('data.children', [])->assertJsonPath('data.facebook_url', null);
        $this->as($admin);
        $this->putJson("/api/v1/team/{$crew->id}/personal-details", ['revision' => 1, 'marital_status' => 'single'])->assertConflict();
        $this->getJson("/api/v1/team/{$crew->id}/personal-details")->assertOk()->assertJsonPath('data.marital_status', 'divorced');
        $this->assertDatabaseHas('staff_personal_details', ['user_id' => $crew->id, 'updated_by' => $hr->id]);
    }

    private function as(User $user): void
    {
        $this->app['auth']->forgetGuards();
        $this->withToken($user->createToken('t')->plainTextToken);
    }
}
