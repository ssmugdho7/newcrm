<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\ChatMessage;
use App\Models\ChatRoom;
use App\Models\CustomerAccount;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class TeamChatTest extends TestCase
{
    use RefreshDatabase;

    private User $ana;

    private User $ben;

    private User $admin;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
        $this->ana = User::factory()->create(['role' => UserRole::Staff, 'name' => 'Ana', 'permissions' => []]);
        $this->ben = User::factory()->create(['role' => UserRole::Staff, 'name' => 'Ben', 'permissions' => []]);
        $this->admin = User::factory()->create(['role' => UserRole::Admin, 'name' => 'Zoe Admin']);
    }

    private function direct(): int
    {
        Sanctum::actingAs($this->ana);

        return $this->postJson('/api/v1/chat/rooms', ['user_id' => $this->ben->id])->assertCreated()->assertJsonPath('data.name', 'Ben')->json('data.id');
    }

    private function group(): int
    {
        Sanctum::actingAs($this->ana);

        return $this->postJson('/api/v1/chat/rooms', ['name' => 'Decks', 'member_ids' => [$this->ben->id]])->assertCreated()->json('data.id');
    }

    public function test_two_people_share_one_conversation_with_unread_counts(): void
    {
        $room = $this->direct();
        $this->postJson("/api/v1/chat/rooms/{$room}/messages", ['message' => 'Is 100% of the deck done?'])->assertCreated()->assertJsonPath('data.mine', true);

        Sanctum::actingAs($this->ben);
        $this->assertSame($room, $this->postJson('/api/v1/chat/rooms', ['user_id' => $this->ana->id])->json('data.id'), 'the same room from either side');
        $this->getJson('/api/v1/notifications')->assertOk()->assertJsonPath('chat_unread', 1);
        $this->getJson('/api/v1/chat/rooms?q=100%25')->assertOk()->assertJsonPath('data.0.unread', 1)->assertJsonPath('data.0.name', 'Ana')
            ->assertJsonPath('data.0.last.text', 'Is 100% of the deck done?')->assertJsonCount(1, 'results');
        $this->getJson('/api/v1/chat/rooms?q=100_')->assertJsonCount(0, 'results');
        $message = $this->getJson("/api/v1/chat/rooms/{$room}")->assertOk()->assertJsonPath('messages.0.mine', false)->json('messages.0.id');
        $this->postJson("/api/v1/chat/rooms/{$room}/read", ['message_id' => $message])->assertOk()->assertJsonPath('unread', 0);

        Sanctum::actingAs($this->ana);
        $members = collect($this->getJson("/api/v1/chat/rooms/{$room}")->json('data.members'))->pluck('last_read_id', 'name');
        $this->assertSame($message, $members['Ben'], 'the sender can see it was read');
    }

    public function test_nobody_outside_a_conversation_can_reach_it(): void
    {
        $room = $this->direct();
        $message = $this->post("/api/v1/chat/rooms/{$room}/messages", ['message' => 'private', 'file' => UploadedFile::fake()->image('wall.png')])->assertCreated()->json('data.id');

        Sanctum::actingAs($this->admin);
        $this->getJson('/api/v1/chat/rooms?q=private')->assertOk()->assertJsonCount(0, 'data')->assertJsonCount(0, 'results');
        $this->getJson("/api/v1/chat/rooms/{$room}")->assertNotFound();
        $this->getJson("/api/v1/chat/messages/{$message}/file")->assertNotFound();
        $this->postJson("/api/v1/chat/rooms/{$room}/messages", ['message' => 'hi'])->assertNotFound();
        $this->postJson("/api/v1/chat/rooms/{$room}/read", ['message_id' => $message])->assertNotFound();
        $this->postJson("/api/v1/chat/messages/{$message}/reaction", ['emoji' => '👍'])->assertNotFound();
        $this->deleteJson("/api/v1/chat/rooms/{$room}", ['confirmation' => 'DELETE'])->assertNotFound();
        $this->deleteJson("/api/v1/chat/messages/{$message}")->assertNotFound();

        $customer = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => CustomerAccount::factory()->create()->id]);
        Sanctum::actingAs($this->ana);
        $this->postJson('/api/v1/chat/rooms', ['user_id' => $customer->id])->assertUnprocessable();
        $this->postJson('/api/v1/chat/rooms', ['user_id' => $this->ana->id])->assertUnprocessable();
        $this->postJson('/api/v1/chat/rooms', ['name' => 'Mixed', 'member_ids' => [$customer->id]])->assertUnprocessable();
        Sanctum::actingAs($customer);
        $this->getJson('/api/v1/chat/rooms')->assertForbidden();
    }

    public function test_files_are_private_and_only_real_pictures_open_inline(): void
    {
        $room = $this->direct();
        $photo = $this->post("/api/v1/chat/rooms/{$room}/messages", ['file' => UploadedFile::fake()->image('wall.png')])->assertCreated()
            ->assertJsonPath('data.file.image', true)->assertJsonPath('data.body', null)->json('data.id');
        $pdf = $this->post("/api/v1/chat/rooms/{$room}/messages", ['file' => UploadedFile::fake()->createWithContent('quote.txt', 'plain')])->assertCreated()->json('data.id');
        $this->postJson("/api/v1/chat/rooms/{$room}/messages", ['file' => UploadedFile::fake()->create('run.html', 2, 'text/html')])->assertUnprocessable();
        $this->postJson("/api/v1/chat/rooms/{$room}/messages", [])->assertUnprocessable();

        Sanctum::actingAs($this->ben);
        $this->get("/api/v1/chat/messages/{$photo}/file")->assertOk()->assertHeader('Content-Type', 'image/png');
        $this->assertStringStartsWith('attachment', $this->get("/api/v1/chat/messages/{$pdf}/file")->assertOk()->headers->get('Content-Disposition'));
        $path = ChatMessage::findOrFail($photo)->storagePath();
        Storage::disk('local')->put($path, '<html><script>alert(1)</script></html>');
        $this->get("/api/v1/chat/messages/{$photo}/file")->assertOk()->assertHeader('Content-Type', 'application/octet-stream');
    }

    public function test_people_change_and_take_back_only_their_own_messages(): void
    {
        $room = $this->direct();
        $id = $this->post("/api/v1/chat/rooms/{$room}/messages", ['message' => 'Tuseday', 'file' => UploadedFile::fake()->image('wall.png')])->json('data.id');
        $this->patchJson("/api/v1/chat/messages/{$id}", ['message' => 'Tuesday'])->assertOk()->assertJsonPath('data.body', 'Tuesday')->assertJsonPath('data.edited', true);

        Sanctum::actingAs($this->ben);
        $this->patchJson("/api/v1/chat/messages/{$id}", ['message' => 'Never'])->assertForbidden();
        $this->deleteJson("/api/v1/chat/messages/{$id}")->assertForbidden();
        $this->postJson("/api/v1/chat/messages/{$id}/reaction", ['emoji' => 'lol'])->assertUnprocessable();
        $this->postJson("/api/v1/chat/messages/{$id}/reaction", ['emoji' => '👍'])->assertOk()->assertJsonPath('data.reactions.0.count', 1)->assertJsonPath('data.reactions.0.names', 'Ben');
        $this->postJson("/api/v1/chat/messages/{$id}/reaction", ['emoji' => '👍'])->assertOk()->assertJsonCount(0, 'data.reactions');

        Sanctum::actingAs($this->ana);
        $path = ChatMessage::findOrFail($id)->storagePath();
        $this->deleteJson("/api/v1/chat/messages/{$id}")->assertUnprocessable();
        $this->deleteJson("/api/v1/chat/messages/{$id}", ['confirmation' => 'DELETE'])->assertNoContent();
        Storage::disk('local')->assertMissing($path);
        $this->getJson("/api/v1/chat/rooms/{$room}")->assertJsonPath('messages.0.removed', true)->assertJsonPath('messages.0.body', null)->assertJsonPath('messages.0.file', null);
        $this->patchJson("/api/v1/chat/messages/{$id}", ['message' => 'Back'])->assertNotFound();
        $this->getJson('/api/v1/chat/rooms')->assertJsonPath('data.0.last.text', 'Message removed');
    }

    public function test_the_creator_or_an_administrator_in_the_group_manages_it(): void
    {
        $room = $this->group();
        $this->postJson("/api/v1/chat/rooms/{$room}/messages", ['message' => 'First'])->assertCreated();

        Sanctum::actingAs($this->ben);
        $this->patchJson("/api/v1/chat/rooms/{$room}", ['name' => 'Mine'])->assertForbidden();
        $this->deleteJson("/api/v1/chat/rooms/{$room}", ['confirmation' => 'DELETE'])->assertForbidden();

        Sanctum::actingAs($this->ana);
        $this->patchJson("/api/v1/chat/rooms/{$room}", ['name' => 'Deck leads', 'member_ids' => [$this->ben->id, $this->admin->id]])->assertOk()->assertJsonCount(3, 'data.members');
        Sanctum::actingAs($this->admin);
        $this->getJson('/api/v1/chat/rooms')->assertJsonPath('data.0.unread', 0)->assertJsonPath('data.0.can_manage', true);
        $this->deleteJson("/api/v1/chat/rooms/{$room}")->assertUnprocessable();

        Sanctum::actingAs($this->ben);
        $this->postJson("/api/v1/chat/rooms/{$room}/leave")->assertNoContent();
        $this->getJson("/api/v1/chat/rooms/{$room}")->assertNotFound();

        Sanctum::actingAs($this->admin);
        $this->deleteJson("/api/v1/chat/rooms/{$room}", ['confirmation' => 'DELETE'])->assertNoContent();
        $this->assertSame([0, 0], [ChatRoom::query()->count(), ChatMessage::query()->count()]);
        $direct = $this->direct();
        $this->postJson("/api/v1/chat/rooms/{$direct}/leave")->assertUnprocessable();
        $this->deleteJson("/api/v1/chat/rooms/{$direct}", ['confirmation' => 'DELETE'])->assertForbidden();
    }

    public function test_history_pages_back_and_a_conversation_with_former_staff_is_read_only(): void
    {
        $room = $this->direct();
        foreach (range(1, 45) as $number) {
            ChatMessage::query()->create(['chat_room_id' => $room, 'user_id' => $this->ben->id, 'body' => "Message {$number}"]);
        }
        $first = $this->getJson("/api/v1/chat/rooms/{$room}")->assertOk()->assertJsonCount(40, 'messages')->assertJsonPath('has_more', true)->assertJsonPath('messages.39.body', 'Message 45')->json('messages.0.id');
        $this->getJson("/api/v1/chat/rooms/{$room}?before={$first}")->assertOk()->assertJsonCount(5, 'messages')->assertJsonPath('has_more', false)->assertJsonPath('messages.0.body', 'Message 1');

        $this->ben->forceFill(['disabled_at' => now()])->save();
        $this->getJson("/api/v1/chat/rooms/{$room}")->assertOk()->assertJsonPath('data.can_send', false);
        $this->postJson("/api/v1/chat/rooms/{$room}/messages", ['message' => 'Hello?'])->assertUnprocessable();
    }
}
