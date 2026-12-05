<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Announcement;
use App\Models\User;
use App\Support\SafeHtml;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Announcements, as in the legacy CRM: administrators write them for staff, customers or both;
 * everyone they are meant for sees them on their dashboard until they dismiss them.
 */
class AnnouncementController extends Controller
{
    /** The signed-in person's announcements, newest first. ?unread=1 leaves out dismissed ones. */
    public function index(Request $request): JsonResponse
    {
        $input = $request->validate(['unread' => ['sometimes', 'boolean']]);
        $user = $request->user();
        $dismissed = $this->dismissedIds($user);
        $announcements = Announcement::query()->visibleTo($user)
            ->when($input['unread'] ?? false, fn ($query) => $query->whereNotIn('id', $dismissed))
            ->latest()->latest('id')->limit(100)->get();

        return response()->json(['data' => $announcements->map(fn (Announcement $announcement) => $this->forReader($announcement, $dismissed))->all()]);
    }

    /** Only someone the announcement is meant for (or an administrator) can open it. */
    public function show(Request $request, Announcement $announcement): JsonResponse
    {
        $user = $request->user();
        if (! $this->canRead($user, $announcement)) {
            abort(404);
        }
        $data = $this->forReader($announcement, $this->dismissedIds($user));
        if (Gate::allows('manage-crm')) {
            $data += $this->forAdmin($announcement);
        }

        return response()->json(['data' => $data]);
    }

    /** Dismissing twice is harmless. */
    public function dismiss(Request $request, Announcement $announcement): Response
    {
        $user = $request->user();
        if (! Announcement::query()->visibleTo($user)->whereKey($announcement->id)->exists()) {
            abort(404);
        }
        DB::table('announcement_dismissals')->insertOrIgnore(['announcement_id' => $announcement->id, 'user_id' => $user->id, 'created_at' => now()]);

        return response()->noContent();
    }

    public function manage(): JsonResponse
    {
        Gate::authorize('manage-crm');
        $announcements = Announcement::query()->withCount('dismissedBy')->latest()->latest('id')->get();

        return response()->json(['data' => $announcements->map(fn (Announcement $announcement) => $this->forReader($announcement, []) + $this->forAdmin($announcement))->all()]);
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize('manage-crm');
        $announcement = Announcement::query()->create($this->input($request) + [
            'author_name' => mb_substr((string) $request->user()->name, 0, 150),
            'created_by' => $request->user()->id,
        ]);

        return response()->json(['data' => $this->forReader($announcement, []) + $this->forAdmin($announcement)], 201);
    }

    /** Editing doesn't bring an announcement back for people who already dismissed it. */
    public function update(Request $request, Announcement $announcement): JsonResponse
    {
        Gate::authorize('manage-crm');
        $announcement->update($this->input($request));

        return response()->json(['data' => $this->forReader($announcement, []) + $this->forAdmin($announcement)]);
    }

    public function destroy(Request $request, Announcement $announcement): Response
    {
        Gate::authorize('manage-crm');
        $request->validate(['confirmation' => ['required', 'string', Rule::in(['DELETE'])]]);
        $announcement->delete();

        return response()->noContent();
    }

    private function canRead(User $user, Announcement $announcement): bool
    {
        return $user->isAdmin() || ($user->isStaff() ? $announcement->show_to_staff : $announcement->show_to_customers);
    }

    /** @return list<int> */
    private function dismissedIds(User $user): array
    {
        return DB::table('announcement_dismissals')->where('user_id', $user->id)->pluck('announcement_id')->map(fn ($id) => (int) $id)->all();
    }

    /** @return array<string, mixed> */
    private function input(Request $request): array
    {
        $input = $request->validate([
            'name' => ['required', 'string', 'max:191'],
            'message' => ['required', 'string', 'max:200000'],
            'show_to_staff' => ['sometimes', 'boolean'],
            'show_to_customers' => ['sometimes', 'boolean'],
            'show_author' => ['sometimes', 'boolean'],
        ]);
        $message = SafeHtml::clean($input['message']);
        if (SafeHtml::text($message) === '' && ! str_contains($message, '<img')) {
            throw ValidationException::withMessages(['message' => 'Write the announcement.']);
        }
        $staff = (bool) ($input['show_to_staff'] ?? false);
        $customers = (bool) ($input['show_to_customers'] ?? false);
        if (! $staff && ! $customers) {
            throw ValidationException::withMessages(['show_to_staff' => 'Choose who sees it: staff, customers or both.']);
        }

        return [
            'name' => trim($input['name']),
            'message' => $message,
            'show_to_staff' => $staff,
            'show_to_customers' => $customers,
            'show_author' => (bool) ($input['show_author'] ?? false),
        ];
    }

    /**
     * What a reader sees. The author's name only when the announcement says to show it.
     *
     * @param  list<int>  $dismissed
     * @return array<string, mixed>
     */
    private function forReader(Announcement $announcement, array $dismissed): array
    {
        return [
            'id' => $announcement->id,
            'name' => $announcement->name,
            'message' => $announcement->message,
            'excerpt' => SafeHtml::text($announcement->message, 200),
            'author' => $announcement->show_author ? $announcement->author_name : null,
            'dismissed' => in_array($announcement->id, $dismissed, true),
            'created_at' => $announcement->created_at?->toIso8601String(),
        ];
    }

    /** @return array<string, mixed> */
    private function forAdmin(Announcement $announcement): array
    {
        return [
            'show_to_staff' => $announcement->show_to_staff,
            'show_to_customers' => $announcement->show_to_customers,
            'show_author' => $announcement->show_author,
            'author_name' => $announcement->author_name,
            'dismissals' => $announcement->dismissed_by_count ?? $announcement->dismissedBy()->count(),
            'updated_at' => $announcement->updated_at?->toIso8601String(),
        ];
    }
}
