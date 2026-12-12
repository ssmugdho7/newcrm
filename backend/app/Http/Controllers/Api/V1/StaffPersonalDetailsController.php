<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Models\StaffPersonalDetail;
use App\Models\User;
use App\Support\Permissions;
use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

/**
 * Date of birth, marital status, children and social profiles. A staff member sees and edits their
 * own on their profile; people with hr.manage (and administrators) see and edit everyone's on the
 * team page. Nobody else can read them, and customers never can.
 */
class StaffPersonalDetailsController extends Controller
{
    public function showOwn(Request $request): JsonResponse
    {
        $user = $this->staff($request->user());

        return response()->json(['data' => $this->present($user->staffPersonalDetail)]);
    }

    public function updateOwn(Request $request): JsonResponse
    {
        $user = $this->staff($request->user());

        return response()->json(['data' => $this->save($request, $user)]);
    }

    public function show(int $member): JsonResponse
    {
        Gate::authorize(Permissions::HR_MANAGE);

        return response()->json(['data' => $this->present($this->member($member)->staffPersonalDetail)]);
    }

    public function update(Request $request, int $member): JsonResponse
    {
        Gate::authorize(Permissions::HR_MANAGE);

        return response()->json(['data' => $this->save($request, $this->member($member))]);
    }

    private function staff(User $user): User
    {
        abort_unless(in_array($user->role, [UserRole::Admin, UserRole::Staff], true), 403);

        return $user;
    }

    private function member(int $id): User
    {
        return User::query()->whereIn('role', [UserRole::Admin, UserRole::Staff])->findOrFail($id);
    }

    /** @return array<string, mixed> */
    private function save(Request $request, User $user): array
    {
        $social = fn (string $network): array => ['nullable', 'string', 'max:255', function (string $attribute, mixed $value, Closure $fail) use ($network): void {
            if (StaffPersonalDetail::socialUrl($network, $value) === null) {
                $fail('Enter a '.ucfirst($network).' profile address, like https://www.'.StaffPersonalDetail::SOCIAL[$network].'/yourname.');
            }
        }];
        $input = $request->validate([
            'revision' => ['nullable', 'integer', 'min:1'],
            'birth_date' => ['nullable', 'date_format:Y-m-d', 'after:1900-01-01', 'before:today'],
            'marital_status' => ['nullable', Rule::in(StaffPersonalDetail::MARITAL)],
            'children' => ['nullable', 'array', 'max:'.StaffPersonalDetail::MAX_CHILDREN],
            'children.*.name' => ['nullable', 'string', 'max:80'],
            'children.*.birth_date' => ['nullable', 'date_format:Y-m-d', 'after:1900-01-01', 'before_or_equal:today'],
            'facebook_url' => $social('facebook'),
            'linkedin_url' => $social('linkedin'),
            'instagram_url' => $social('instagram'),
        ], [
            'birth_date.before' => 'Enter a date of birth in the past.',
            'children.max' => 'List up to '.StaffPersonalDetail::MAX_CHILDREN.' children.',
            'children.*.birth_date.before_or_equal' => "A child's date of birth can't be in the future.",
        ]);

        $children = collect($input['children'] ?? [])
            ->map(fn (array $child): array => ['name' => filled($child['name'] ?? null) ? trim($child['name']) : null, 'birth_date' => $child['birth_date'] ?? null])
            ->filter(fn (array $child): bool => $child['name'] !== null || $child['birth_date'] !== null)
            ->values()->all();

        DB::transaction(function () use ($request, $user, $input, $children): void {
            $details = StaffPersonalDetail::query()->where('user_id', $user->id)->lockForUpdate()->first() ?? new StaffPersonalDetail;
            if ($details->exists && (int) ($input['revision'] ?? 0) !== $details->revision) {
                abort(409, 'These details changed. Refresh before saving again.');
            }
            $details->forceFill([
                'user_id' => $user->id,
                'birth_date' => $input['birth_date'] ?? null,
                'marital_status' => $input['marital_status'] ?? null,
                'children' => $children,
                'facebook_url' => StaffPersonalDetail::socialUrl('facebook', $input['facebook_url'] ?? null),
                'linkedin_url' => StaffPersonalDetail::socialUrl('linkedin', $input['linkedin_url'] ?? null),
                'instagram_url' => StaffPersonalDetail::socialUrl('instagram', $input['instagram_url'] ?? null),
                'revision' => $details->exists ? $details->revision + 1 : 1,
                'updated_by' => $request->user()->id,
            ])->save();
        }, 3);

        return $this->present($user->fresh()->staffPersonalDetail);
    }

    /** @return array<string, mixed>|null */
    private function present(?StaffPersonalDetail $details): ?array
    {
        if ($details === null) {
            return null;
        }

        return [
            'revision' => $details->revision,
            'birth_date' => $details->birth_date?->toDateString(),
            'marital_status' => $details->marital_status,
            'children' => $details->children ?? [],
            'facebook_url' => $details->facebook_url,
            'linkedin_url' => $details->linkedin_url,
            'instagram_url' => $details->instagram_url,
            'updated_at' => $details->updated_at?->toIso8601String(),
        ];
    }
}
