<?php

namespace Tests\Feature;

use App\Console\Commands\SetModuleCode;
use App\Enums\UserRole;
use App\Models\CrmSetting;
use App\Models\User;
use App\Support\ModuleLock;
use Illuminate\Console\OutputStyle;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Symfony\Component\Console\Input\ArrayInput;
use Symfony\Component\Console\Output\NullOutput;
use Tests\TestCase;

class ModuleLockTest extends TestCase
{
    use RefreshDatabase;

    private function signIn(UserRole $role = UserRole::Admin): User
    {
        $user = User::factory()->create(['role' => $role, 'permissions' => []]);
        Sanctum::actingAs($user);

        return $user;
    }

    public function test_the_help_chat_and_the_voice_are_locked_until_the_code_is_typed(): void
    {
        $owner = $this->signIn();
        $this->getJson('/api/v1/addons/navigation')->assertOk()->assertJsonPath('open', []);
        foreach (['help', 'voice', 'voice/answers?about=leads'] as $path) {
            $this->getJson("/api/v1/$path")->assertStatus(423);
        }
        $this->postJson('/api/v1/help/ask', [])->assertStatus(423);
        $this->postJson('/api/v1/voice/think', [])->assertStatus(423);

        // Without a code there is nothing to type: it stays locked for administrators too.
        $this->getJson('/api/v1/module-locks')->assertOk()->assertJsonPath('meta.may_change', false);
        $this->putJson('/api/v1/module-locks/voice', ['code' => ''])->assertForbidden();

        ModuleLock::setCode(ModuleLock::hash('Open Sesame'), $owner);
        $this->putJson('/api/v1/module-locks/voice', ['code' => 'sesame'])->assertUnprocessable()->assertJsonValidationErrors('code');
        $this->getJson('/api/v1/voice')->assertStatus(423);
        $answer = $this->putJson('/api/v1/module-locks/voice', ['code' => ' Open sesame '])->assertOk()
            ->assertJsonPath('data', [['key' => 'assistant', 'open' => false], ['key' => 'voice', 'open' => true]])->assertJsonPath('meta.may_change', true);
        $this->assertStringNotContainsString('$2y$', $answer->getContent());
        $this->getJson('/api/v1/voice')->assertOk();
        $this->getJson('/api/v1/help')->assertStatus(423);
        $this->getJson('/api/v1/addons/navigation')->assertOk()->assertJsonPath('open', ['voice']);

        $this->deleteJson('/api/v1/module-locks/voice')->assertOk()->assertJsonPath('data.1.open', false);
        $this->getJson('/api/v1/voice')->assertStatus(423);
        $this->putJson('/api/v1/module-locks/sales', ['code' => 'open sesame'])->assertNotFound();
    }

    public function test_only_the_administrator_with_the_code_unlocks_and_locks(): void
    {
        $owner = $this->signIn();
        ModuleLock::setCode(ModuleLock::hash('open sesame'), $owner);
        ModuleLock::change('assistant', true, $owner->id);

        $this->signIn();
        $this->getJson('/api/v1/module-locks')->assertOk()->assertJsonPath('meta.may_change', false)->assertJsonPath('data.0.open', true);
        $this->putJson('/api/v1/module-locks/voice', ['code' => 'open sesame'])->assertForbidden();
        $this->deleteJson('/api/v1/module-locks/assistant')->assertForbidden();
        $this->signIn(UserRole::Staff);
        $this->getJson('/api/v1/module-locks')->assertForbidden();
        $this->putJson('/api/v1/module-locks/voice', ['code' => 'open sesame'])->assertForbidden();
        $this->assertSame(['assistant'], ModuleLock::open());

        // Whoever is no longer an administrator can't either.
        $owner->forceFill(['role' => UserRole::Staff])->save();
        Sanctum::actingAs($owner);
        $this->putJson('/api/v1/module-locks/voice', ['code' => 'open sesame'])->assertForbidden();
    }

    public function test_guessing_the_code_stops_after_five_tries(): void
    {
        $owner = $this->signIn();
        ModuleLock::setCode(ModuleLock::hash('open sesame'), $owner);
        foreach (range(1, 5) as $try) {
            $this->putJson('/api/v1/module-locks/voice', ['code' => "guess $try"])->assertJsonPath('errors.code.0', 'That code is not right.');
        }
        $this->putJson('/api/v1/module-locks/voice', ['code' => 'open sesame'])->assertJsonPath('errors.code.0', 'Too many wrong codes. Try again later.');
        $this->assertSame([], ModuleLock::open());

        $this->travel(16)->minutes();
        $this->putJson('/api/v1/module-locks/voice', ['code' => 'open sesame'])->assertOk();
    }

    public function test_the_server_command_takes_only_a_hash_and_an_administrator(): void
    {
        $command = app(SetModuleCode::class);
        $command->setOutput(new OutputStyle(new ArrayInput([]), new NullOutput));
        $owner = User::factory()->create(['role' => UserRole::Admin]);
        $this->assertSame(SetModuleCode::INVALID, $command->store('open sesame', $owner));
        $this->assertNull(CrmSetting::read('module_code'));
        $this->assertSame(SetModuleCode::SUCCESS, $command->store(ModuleLock::hash('open sesame'), $owner));
        $this->assertTrue(ModuleLock::mayChange($owner));

        $staff = User::factory()->create(['role' => UserRole::Staff]);
        $this->artisan('crm:module-code', ['email' => $staff->email])->assertExitCode(SetModuleCode::INVALID);
    }
}
