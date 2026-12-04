<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Gate;

class DirectoryController extends Controller
{
    public function __invoke(): JsonResponse
    {
        Gate::authorize('view-staff-directory');

        $staff = User::query()
            ->whereIn('role', [UserRole::Admin->value, UserRole::Staff->value])->whereNull('disabled_at')
            ->orderBy('name')
            ->orderBy('id')
            ->get(['id', 'name']);

        return response()->json(['data' => $staff]);
    }
}
