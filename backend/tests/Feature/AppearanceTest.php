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

    public function test_logos_and_browser_icon_are_published_and_removed_like_the_other_images(): void
    {
        Storage::fake('local');
        $this->authenticate(UserRole::Admin);
        $this->post('/api/v1/appearance', $this->theme() + ['favicon_file' => UploadedFile::fake()->image('icon.png', 8, 8)])
            ->assertUnprocessable()->assertJsonValidationErrors('favicon_file');

        $data = $this->post('/api/v1/appearance', $this->theme() + [
            'logo_file' => UploadedFile::fake()->image('logo.png', 200, 60),
            'logo_dark_file' => UploadedFile::fake()->image('logo-dark.png', 200, 60),
            'contract_logo_file' => UploadedFile::fake()->image('contract.jpg', 400, 120),
            'favicon_file' => UploadedFile::fake()->image('icon.png', 64, 64),
        ])->assertOk()->json('data');
        foreach (['logo', 'logo_dark', 'contract_logo', 'favicon'] as $slot) {
            $this->assertIsString($data[$slot.'_image']);
            $this->get('/api/v1/public/appearance/media/'.$data[$slot.'_image'])->assertOk();
        }
        $this->assertNull($data['background_image']);

        $this->deleteJson('/api/v1/appearance/images/contract_logo', ['confirmation' => 'DELETE'])->assertNoContent();
        $this->getJson('/api/v1/public/appearance')->assertJsonPath('data.contract_logo_image', null)
            ->assertJsonPath('data.logo_dark_image', $data['logo_dark_image']);
        $this->deleteJson('/api/v1/appearance/images/unknown', ['confirmation' => 'DELETE'])->assertNotFound();
    }

    private function authenticate(UserRole $role): void
    {
        $this->app['auth']->forgetGuards();
        $user = User::factory()->create(['role' => $role]);
        $this->withToken($user->createToken('appearance-test')->plainTextToken)
            ->withHeader('Accept', 'application/json');
    }

    public function test_the_brand_tagline_shows_on_one_line_or_two(): void
    {
        $this->getJson('/api/v1/public/appearance')->assertOk()
            ->assertJsonPath('data.brand_tagline', 'Contractors USA')->assertJsonPath('data.brand_layout', 'two_lines');

        $this->authenticate(UserRole::Admin);
        $this->postJson('/api/v1/appearance', $this->theme() + ['brand_layout' => 'sideways'])->assertUnprocessable()->assertJsonValidationErrors('brand_layout');
        $this->postJson('/api/v1/appearance', $this->theme() + ['brand_tagline' => str_repeat('x', 49)])->assertUnprocessable()->assertJsonValidationErrors('brand_tagline');
        $this->postJson('/api/v1/appearance', $this->theme() + ['brand_tagline' => 'Roofing & Remodeling', 'brand_layout' => 'one_line'])->assertOk();
        $this->getJson('/api/v1/public/appearance')
            ->assertJsonPath('data.brand_tagline', 'Roofing & Remodeling')->assertJsonPath('data.brand_layout', 'one_line');

        // An empty tagline means just the name; leaving the layout out keeps two lines.
        $this->postJson('/api/v1/appearance', $this->theme() + ['brand_tagline' => ''])->assertOk()
            ->assertJsonPath('data.brand_tagline', '')->assertJsonPath('data.brand_layout', 'two_lines');
    }

    public function test_the_sign_in_pages_say_powered_by_smartchoice_unless_changed(): void
    {
        $this->getJson('/api/v1/public/appearance')->assertOk()
            ->assertJsonPath('data.powered_by', 'SmartChoice')->assertJsonPath('data.powered_by_url', 'https://justsmartchoice.com');

        $this->authenticate(UserRole::Admin);
        $this->postJson('/api/v1/appearance', $this->theme() + ['powered_by' => 'SmartChoice', 'powered_by_url' => 'http://justsmartchoice.com'])
            ->assertUnprocessable()->assertJsonValidationErrors('powered_by_url');
        $this->postJson('/api/v1/appearance', $this->theme() + ['powered_by' => 'SmartChoice', 'powered_by_url' => 'javascript:alert(1)'])
            ->assertUnprocessable()->assertJsonValidationErrors('powered_by_url');
        $this->postJson('/api/v1/appearance', $this->theme() + ['powered_by' => 'SmartChoice Tech', 'powered_by_url' => 'https://justsmartchoice.com/about'])->assertOk();
        $this->getJson('/api/v1/public/appearance')
            ->assertJsonPath('data.powered_by', 'SmartChoice Tech')->assertJsonPath('data.powered_by_url', 'https://justsmartchoice.com/about');

        // An empty name hides the line.
        $this->postJson('/api/v1/appearance', $this->theme() + ['powered_by' => '', 'powered_by_url' => ''])->assertOk()
            ->assertJsonPath('data.powered_by', '')->assertJsonPath('data.powered_by_url', '');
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
