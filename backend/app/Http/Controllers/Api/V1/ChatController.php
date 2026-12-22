<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Models\ChatMessage;
use App\Models\ChatRoom;
use App\Models\User;
use App\Support\Phrases;
use App\Support\UploadTypes;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\File;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Staff team chat. Any active staff member can message another or start a group; only a
 * conversation's members can see it, and a room someone isn't in answers 404.
 */
class ChatController extends Controller
{
    private const PAGE = 40;

    /** My conversations, newest first, the people I can message, and (with ?q=) matching messages. */
    public function index(Request $request): JsonResponse
    {
        Gate::authorize('view-staff-directory');
        $input = $request->validate(['q' => ['sometimes', 'nullable', 'string', 'max:100']]);
        $user = $request->user();
        $rooms = ChatRoom::query()->forUser($user)->with('members:id,name,disabled_at')
            ->orderByRaw('coalesce(last_message_at, created_at) desc')->orderByDesc('id')->get();
        $latest = ChatMessage::query()->with('author:id,name')
            ->whereIn('id', ChatMessage::query()->whereIn('chat_room_id', $rooms->modelKeys())->groupBy('chat_room_id')->selectRaw('max(id)'))
            ->get()->keyBy('chat_room_id');
        $unread = ChatRoom::unreadFor($user);
        $term = trim((string) ($input['q'] ?? ''));

        return response()->json([
            'data' => $rooms->map(fn (ChatRoom $room): array => $this->summary($room, $user) + [
                'unread' => $unread[$room->id] ?? 0,
                'last' => ($message = $latest->get($room->id)) === null ? null : [
                    'text' => filled($message->body) && $message->removed_at === null ? $message->preview() : Phrases::label($message->preview()),
                    'author' => $message->user_id === $user->id ? 'You' : $message->author?->name,
                    'at' => $message->created_at?->toISOString(),
                ],
            ])->values(),
            'people' => $this->staff()->whereKeyNot($user->id)->orderBy('name')->orderBy('id')->get(['id', 'name']),
            'results' => $term === '' ? [] : $this->search($rooms, $user, $term),
        ]);
    }

    /** Opens the conversation with one person (the existing one if there is one), or starts a group. */
    public function store(Request $request): JsonResponse
    {
        Gate::authorize('view-staff-directory');
        $user = $request->user();
        if ($request->has('user_id')) {
            $input = $request->validate(['user_id' => ['required', 'integer', Rule::notIn([$user->id]), $this->activeStaff()]]);
            $other = (int) $input['user_id'];
            $room = DB::transaction(function () use ($user, $other): ChatRoom {
                $room = ChatRoom::query()->createOrFirst(['direct_key' => ChatRoom::directKey($user->id, $other)], ['created_by' => $user->id]);
                $room->members()->syncWithoutDetaching([$user->id, $other]);

                return $room;
            });
        } else {
            $input = $this->groupInput($request, required: true);
            $room = DB::transaction(function () use ($user, $input): ChatRoom {
                $room = ChatRoom::query()->create(['name' => $input['name'], 'created_by' => $user->id]);
                $room->members()->sync(array_unique([$user->id, ...array_map('intval', $input['member_ids'])]));

                return $room;
            });
        }

        return response()->json(['data' => $this->summary($room->load('members:id,name,disabled_at'), $user)], 201);
    }

    /** The newest messages, or the ones before ?before= (a message id), oldest first. */
    public function show(Request $request, int $room): JsonResponse
    {
        $user = $request->user();
        $record = $this->room($user, $room)->load('members:id,name,disabled_at');
        $input = $request->validate(['before' => ['sometimes', 'nullable', 'integer', 'min:1']]);
        $messages = $record->messages()->with('author:id,name')
            ->when($input['before'] ?? null, fn ($query, $before) => $query->where('id', '<', $before))
            ->latest('id')->limit(self::PAGE + 1)->get();
        $more = $messages->count() > self::PAGE;
        $names = $record->members->pluck('name', 'id');

        return response()->json([
            'data' => $this->summary($record, $user),
            'messages' => $messages->take(self::PAGE)->reverse()->values()->map(fn (ChatMessage $message): array => $this->message($message, $user, $names)),
            'has_more' => $more,
        ]);
    }

    public function update(Request $request, int $room): JsonResponse
    {
        $user = $request->user();
        $record = $this->room($user, $room);
        abort_unless($record->managedBy($user), 403);
        $input = $this->groupInput($request, required: false);
        DB::transaction(function () use ($record, $input, $user): void {
            if (isset($input['name'])) {
                $record->update(['name' => $input['name']]);
            }
            if (isset($input['member_ids'])) {
                // Former staff stay listed as members; the picker only offers people who can sign in.
                $former = $record->members()->whereNotNull('disabled_at')->pluck('users.id')->all();
                $keep = array_unique([$user->id, ...array_map('intval', $input['member_ids']), ...$former]);
                // People added later start with the history read, so they don't see old messages as new.
                $latest = (int) $record->messages()->max('id');
                $new = array_diff($keep, $record->members()->pluck('users.id')->all());
                $record->members()->sync($keep);
                DB::table('chat_members')->where('chat_room_id', $record->id)->whereIn('user_id', $new)->update(['last_read_id' => $latest]);
            }
        });

        return response()->json(['data' => $this->summary($record->load('members:id,name,disabled_at'), $user)]);
    }

    public function destroy(Request $request, int $room): Response
    {
        $record = $this->room($request->user(), $room);
        abort_unless($record->managedBy($request->user()), 403);
        $request->validate(['confirmation' => ['required', 'string', Rule::in(['DELETE'])]]);
        $blobs = $record->messages()->whereNotNull('blob_id')->pluck('blob_id');
        $record->delete();
        Storage::disk('local')->delete($blobs->map(fn (string $blob): string => 'chat-files/'.$blob)->all());

        return response()->noContent();
    }

    public function leave(Request $request, int $room): Response
    {
        $record = $this->room($request->user(), $room);
        abort_if($record->isDirect(), 422, 'You can only leave a group.');
        $record->members()->detach($request->user()->id);

        return response()->noContent();
    }

    public function read(Request $request, int $room): JsonResponse
    {
        $user = $request->user();
        $record = $this->room($user, $room);
        $input = $request->validate(['message_id' => ['required', 'integer', 'min:1']]);
        $seen = (int) $record->messages()->where('id', '<=', $input['message_id'])->max('id');
        DB::table('chat_members')->where('chat_room_id', $record->id)->where('user_id', $user->id)
            ->where('last_read_id', '<', $seen)->update(['last_read_id' => $seen, 'updated_at' => now()]);

        return response()->json(['unread' => array_sum(ChatRoom::unreadFor($user))]);
    }

    public function send(Request $request, int $room): JsonResponse
    {
        $user = $request->user();
        $record = $this->room($user, $room)->load('members:id,name,disabled_at');
        $input = $request->validate([
            'message' => ['required_without:file', 'nullable', 'string', 'max:10000'],
            'file' => ['sometimes', UploadTypes::rule(['gif'])],
        ]);
        if ($this->closed($record, $user)) {
            throw ValidationException::withMessages(['message' => 'Nobody else in this conversation can sign in any more.']);
        }
        $file = [];
        if ($upload = $request->file('file')) {
            $name = Str::limit(trim(preg_replace('/[\p{Cc}\/\\\\]+/u', '-', $upload->getClientOriginalName()) ?? ''), 180, '');
            $blob = (string) Str::uuid();
            abort_unless(Storage::disk('local')->putFileAs('chat-files', $upload, $blob), 503, 'The file could not be saved.');
            $file = ['file_name' => in_array($name, ['', '.', '..'], true) ? 'File' : $name, 'blob_id' => $blob, 'file_size' => (int) $upload->getSize()];
        }
        try {
            $message = DB::transaction(function () use ($record, $user, $input, $file): ChatMessage {
                $message = $record->messages()->create($file + ['user_id' => $user->id, 'body' => $input['message'] ?? null]);
                $record->update(['last_message_at' => $message->created_at]);
                DB::table('chat_members')->where('chat_room_id', $record->id)->where('user_id', $user->id)->update(['last_read_id' => $message->id]);

                return $message;
            });
        } catch (\Throwable $error) {
            if ($file !== []) {
                Storage::disk('local')->delete('chat-files/'.$file['blob_id']);
            }
            throw $error;
        }

        return response()->json(['data' => $this->message($message->setRelation('author', $user), $user, $record->members->pluck('name', 'id'))], 201);
    }

    public function edit(Request $request, int $message): JsonResponse
    {
        $user = $request->user();
        $record = $this->visibleMessage($user, $message);
        abort_unless($record->user_id === $user->id, 403);
        $input = $request->validate(['message' => [$record->blob_id === null ? 'required' : 'nullable', 'string', 'max:10000']]);
        if (($input['message'] ?? null) !== $record->body) {
            $record->update(['body' => $input['message'] ?? null, 'edited_at' => now()]);
        }

        return response()->json(['data' => $this->message($record, $user, $record->room->members()->pluck('name', 'users.id'))]);
    }

    /** Takes back my own message for everyone: the text and file are gone, a "removed" line stays. */
    public function remove(Request $request, int $message): Response
    {
        $record = $this->visibleMessage($request->user(), $message);
        abort_unless($record->user_id === $request->user()->id, 403);
        $request->validate(['confirmation' => ['required', 'string', Rule::in(['DELETE'])]]);
        $path = $record->blob_id === null ? null : $record->storagePath();
        $record->update(['body' => null, 'file_name' => null, 'blob_id' => null, 'file_size' => null, 'reactions' => null, 'removed_at' => now()]);
        if ($path !== null) {
            Storage::disk('local')->delete($path);
        }

        return response()->noContent();
    }

    /** Adds my reaction, or takes it away if it is already there. */
    public function react(Request $request, int $message): JsonResponse
    {
        $user = $request->user();
        $record = $this->visibleMessage($user, $message);
        $input = $request->validate(['emoji' => ['required', 'string', Rule::in([...ChatMessage::REACTIONS, ...array_keys($record->reactions ?? [])])]]);
        $record = DB::transaction(function () use ($record, $user, $input): ChatMessage {
            $fresh = ChatMessage::query()->lockForUpdate()->findOrFail($record->id);
            $reactions = $fresh->reactions ?? [];
            $people = $reactions[$input['emoji']] ?? [];
            $people = in_array($user->id, $people, true) ? array_values(array_diff($people, [$user->id])) : [...$people, $user->id];
            $reactions[$input['emoji']] = $people;
            $fresh->update(['reactions' => array_filter($reactions) ?: null]);

            return $fresh;
        });

        return response()->json(['data' => $this->message($record, $user, $record->room->members()->pluck('name', 'users.id'))]);
    }

    public function file(Request $request, int $message): StreamedResponse
    {
        $record = $this->visibleMessage($request->user(), $message);
        abort_if($record->blob_id === null || ! Storage::disk('local')->exists($record->storagePath()), 404);
        $disk = Storage::disk('local');
        $headers = ['Cache-Control' => 'private, no-store', 'X-Content-Type-Options' => 'nosniff'];
        // Pictures are served as pictures only when their bytes say so too.
        $type = $record->imageType();
        if ($type !== null && $disk->mimeType($record->storagePath()) === $type) {
            return $disk->response($record->storagePath(), $record->file_name, $headers + ['Content-Type' => $type]);
        }

        return $disk->download($record->storagePath(), $record->file_name, $headers + ['Content-Type' => 'application/octet-stream']);
    }

    private function room(User $user, int $id): ChatRoom
    {
        Gate::forUser($user)->authorize('view-staff-directory');

        return ChatRoom::query()->forUser($user)->findOrFail($id);
    }

    private function visibleMessage(User $user, int $id): ChatMessage
    {
        Gate::forUser($user)->authorize('view-staff-directory');

        return ChatMessage::query()->whereNull('removed_at')->whereHas('room', fn ($room) => $room->forUser($user))->findOrFail($id);
    }

    private function staff()
    {
        return User::query()->whereIn('role', [UserRole::Admin->value, UserRole::Staff->value])->whereNull('disabled_at');
    }

    private function activeStaff()
    {
        return Rule::exists('users', 'id')->whereIn('role', [UserRole::Admin->value, UserRole::Staff->value])->whereNull('disabled_at');
    }

    /** @return array{name?: string, member_ids?: list<int>} */
    private function groupInput(Request $request, bool $required): array
    {
        $need = $required ? 'required' : 'sometimes';

        return $request->validate([
            'name' => [$need, 'required', 'string', 'max:120'],
            'member_ids' => [$need, 'required', 'array', 'list', 'max:100'],
            'member_ids.*' => ['integer', 'distinct', $this->activeStaff()],
        ], ['member_ids.required' => 'Choose at least one person.', 'name.required' => 'Give the group a name.']);
    }

    /** Nobody but me is left who could read a new message. */
    private function closed(ChatRoom $room, User $user): bool
    {
        return $room->members->every(fn (User $member): bool => $member->id === $user->id || $member->disabled_at !== null);
    }

    private function summary(ChatRoom $room, User $user): array
    {
        $others = $room->members->reject(fn (User $member): bool => $member->id === $user->id)->sortBy('name')->values();

        return [
            'id' => $room->id,
            'kind' => $room->isDirect() ? 'direct' : 'group',
            'name' => $room->isDirect() ? ($others->first()?->name ?? Phrases::label('Former staff member')) : $room->name,
            'members' => $room->members->sortBy('name')->values()->map(fn (User $member): array => [
                'id' => $member->id, 'name' => $member->name, 'active' => $member->disabled_at === null, 'last_read_id' => (int) $member->pivot->last_read_id,
            ]),
            'can_manage' => $room->managedBy($user),
            'can_send' => ! $this->closed($room, $user),
        ];
    }

    private function message(ChatMessage $message, User $user, Collection $names): array
    {
        $removed = $message->removed_at !== null;

        return [
            'id' => $message->id,
            'body' => $message->body,
            'author' => $message->author?->name ?? Phrases::label('Former staff member'),
            'mine' => $message->user_id === $user->id,
            'at' => $message->created_at?->toISOString(),
            'edited' => $message->edited_at !== null && ! $removed,
            'removed' => $removed,
            'file' => $message->blob_id === null ? null : ['name' => $message->file_name, 'size' => (int) $message->file_size, 'image' => $message->imageType() !== null],
            'reactions' => collect($message->reactions ?? [])->map(fn (array $people, string $emoji): array => [
                'emoji' => $emoji, 'count' => count($people), 'mine' => in_array($user->id, $people, true),
                'names' => collect($people)->map(fn (int $id): string => $names[$id] ?? 'Someone who left')->join(', '),
            ])->values(),
        ];
    }

    private function search(Collection $rooms, User $user, string $term): array
    {
        $names = $rooms->mapWithKeys(fn (ChatRoom $room): array => [$room->id => $this->summary($room, $user)['name']]);

        return ChatMessage::query()->with('author:id,name')->whereIn('chat_room_id', $rooms->modelKeys())->whereNull('removed_at')
            ->where(fn ($query) => $query->whereRaw('instr(lower(body), ?) > 0', [Str::lower($term)])->orWhereRaw('instr(lower(file_name), ?) > 0', [Str::lower($term)]))
            ->latest('id')->limit(30)->get()
            ->map(fn (ChatMessage $message): array => [
                'id' => $message->id, 'room_id' => $message->chat_room_id, 'room' => $names[$message->chat_room_id],
                'author' => $message->user_id === $user->id ? 'You' : ($message->author?->name ?? Phrases::label('Former staff member')),
                'text' => Str::limit(filled($message->body) ? Str::excerpt(Str::squish($message->body), $term, ['radius' => 70]) ?? $message->preview() : (string) $message->file_name, 200),
                'at' => $message->created_at?->toISOString(),
            ])->all();
    }
}
