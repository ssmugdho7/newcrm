<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Alarm;
use App\Models\ChatRoom;
use App\Models\CrmNotification;
use App\Support\Phrases;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** The signed-in staff member's bell: latest notices and how many are unread. */
class NotificationController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        abort_unless($user->isStaff(), 403);
        $rows = CrmNotification::query()->where('user_id', $user->id)->latest('id')->limit(30)->get();

        return response()->json([
            'data' => $rows->map(fn (CrmNotification $n): array => [
                'id' => $n->id,
                'kind' => $n->kind,
                'title' => Phrases::alert($n->title),
                'body' => Phrases::detail($n->body),
                'url' => $n->url,
                'read' => $n->read_at !== null,
                'created_at' => $n->created_at->toISOString(),
            ]),
            'unread' => CrmNotification::query()->where('user_id', $user->id)->whereNull('read_at')->count(),
            'chat_unread' => array_sum(ChatRoom::unreadFor($user)),
            'alarms' => Alarm::ringingFor($user),
        ]);
    }

    public function read(Request $request): JsonResponse
    {
        $input = $request->validate(['ids' => ['sometimes', 'array', 'list', 'max:100'], 'ids.*' => ['integer']]);
        $user = $request->user();
        abort_unless($user->isStaff(), 403);
        $query = CrmNotification::query()->where('user_id', $user->id)->whereNull('read_at');
        if (isset($input['ids'])) {
            $query->whereKey($input['ids']);
        }
        $query->update(['read_at' => now()]);

        return response()->json(['unread' => CrmNotification::query()->where('user_id', $user->id)->whereNull('read_at')->count()]);
    }
}
