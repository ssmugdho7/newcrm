<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Models\User;
use App\Support\ModuleLock;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** The modules behind a code, on the add-ons page. Administrators see them; one administrator unlocks and locks them. */
class ModuleLockController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        abort_unless($request->user()->role === UserRole::Admin, 403);

        return $this->state($request->user());
    }

    public function unlock(Request $request, string $module): JsonResponse
    {
        abort_unless(ModuleLock::mayChange($request->user()), 403);
        $code = $request->validate(['code' => ['required', 'string', 'max:100']])['code'];
        ModuleLock::unlock($module, $code, $request->user());

        return $this->state($request->user());
    }

    public function lock(Request $request, string $module): JsonResponse
    {
        abort_unless(ModuleLock::mayChange($request->user()), 403);
        ModuleLock::lock($module, $request->user());

        return $this->state($request->user());
    }

    private function state(User $user): JsonResponse
    {
        $open = ModuleLock::open();

        return response()->json([
            'data' => array_map(fn (string $module): array => ['key' => $module, 'open' => in_array($module, $open, true)], ModuleLock::MODULES),
            'meta' => ['may_change' => ModuleLock::mayChange($user)],
        ]);
    }
}
