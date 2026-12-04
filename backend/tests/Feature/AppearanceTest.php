<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class AppearanceTest extends TestCase
{
    use RefreshDatabase;

    public function test_public_appearance_exposes_only_display_fields_and_admin_can_publish(): void
    {
        $this->getJson('/api/v1/public/appearance')
            ->assertOk()
            ->assertJsonPath('data.brand_name', 'Smart Choice')
            ->assertJsonPath('data.background_image', null)
            ->assertJsonMissingPath('data.media')
            ->assertJsonMissingPath('data.updated_at');
        $this->getJson('/api/v1/appearance')->assertUnauthorized();

        foreach ([UserRole::Staff, UserRole::Customer] as $role) {
            $this->authenticate($role);
            $this->getJson('/api/v1/appearance')->assertForbidden();
            $this->postJson('/api/v1/appearance', $this->theme())->assertForbidden();
            $this->deleteJson('/api/v1/appearance/images/background', ['confirmation' => 'DELETE'])->assertForbidden();
        }

        $this->authenticate(UserRole::Admin);
        $this->postJson('/api/v1/appearance', $this->theme() + ['unlisted' => 'hidden value'])
            ->assertOk()->assertJsonPath('data.brand_name', 'Field Services');
        $this->getJson('/api/v1/public/appearance')->assertOk()
            ->assertJsonPath('data.primary_color', '#225533')
            ->assertJsonPath('data.staff_headline', 'Manage your jobs')
            ->assertJsonMissingPath('data.unlisted');
    }

    public function test_color_injection_inaccessible_palette_and_unsupported_images_are_rejected(): void
    {
        Storage::fake('local');
        $this->authenticate(UserRole::Admin);
        $invalid = array_replace($this->theme(), [
            'primary_color' => '#225533;display:none',
            'foreground_file' => UploadedFile::fake()->createWithContent('script.svg', '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
            'background_file' => UploadedFile::fake()->image('oversized.png', 4097, 30),
        ]);
        $this->post('/api/v1/appearance', $invalid)
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['primary_color', 'background_file', 'foreground_file']);

        $this->postJson('/api/v1/appearance', array_replace($this->theme(), [
            'primary_color' => '#ffffff',
            'text_color' => '#ffffff',
        ]))->assertUnprocessable()->assertJsonValidationErrors(['primary_color', 'text_color', 'primary_text_color']);

        $this->assertSame([], Storage::disk('local')->allFiles('appearance'));
        $this->getJson('/api/v1/public/appearance')->assertJsonPath('data.brand_name', 'Smart Choice');
    }

    public function test_images_are_published_as_rasters_and_clearing_requires_exact_confirmation(): void
    {
        Storage::fake('local');
        $this->authenticate(UserRole::Admin);
        $upload = UploadedFile::fake()->image('sky.png', 32, 24);
        $response = $this->post('/api/v1/appearance', $this->theme() + ['background_file' => $upload])
            ->assertOk();
        $id = $response->json('data.background_image');
        $this->assertIsString($id);
        Storage::disk('local')->assertExists('appearance/'.$id);
        $endpoint = '/api/v1/public/appearance/media/'.$id;
        $result = $this->get($endpoint)->assertOk()
            ->assertHeader('Content-Type', 'image/png')
            ->assertHeader('X-Content-Type-Options', 'nosniff');
        $this->assertStringContainsString('immutable', $result->headers->get('Cache-Control'));
        $this->assertSame(file_get_contents($upload->path()), $result->getContent());
        $this->get('/api/v1/public/appearance/media/00000000-0000-0000-0000-000000000001')->assertNotFound();

        foreach (['delete', ' DELETE ', 'yes'] as $wrongConfirmation) {
            $this->deleteJson('/api/v1/appearance/images/background', ['confirmation' => $wrongConfirmation])
                ->assertUnprocessable();
        }
        $this->get($endpoint)->assertOk();
        $this->deleteJson('/api/v1/appearance/images/background', ['confirmation' => 'DELETE'])->assertNoContent();
        $this->get($endpoint)->assertNotFound();
        $this->getJson('/api/v1/public/appearance')->assertJsonPath('data.background_image', null);
        Storage::disk('local')->assertMissing('appearance/'.$id);
    }

    private function authenticate(UserRole $role): void
    {
        $this->app['auth']->forgetGuards();
        $user = User::factory()->create(['role' => $role]);
        $this->withToken($user->createToken('appearance-test')->plainTextToken)
            ->withHeader('Accept', 'application/json');
    }

    private function theme(): array
    {
        return [
            'brand_name' => 'Field Services',
            'staff_headline' => 'Manage your jobs',
            'customer_headline' => 'See your projects',
            'foreground_alt' => 'House icon',
            'primary_color' => '#225533',
            'primary_text_color' => '#ffffff',
            'background_color' => '#f5f5f5',
            'surface_color' => '#ffffff',
            'text_color' => '#152737',
        ];
    }
}
