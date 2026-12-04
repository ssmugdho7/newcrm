<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Resources\UserResource;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class AuthController extends Controller
{
    public function login(Request $request): JsonResponse
    {
        $input = $request->validate([
            'email' => ['required', 'email', 'max:255'],
            'password' => ['required', 'string', 'max:255'],
            'area' => ['required', Rule::in(['staff', 'customer'])],
        ]);

        $guard = Auth::guard('web');
        $authenticated = $guard->once([
            'email' => Str::lower($input['email']),
            'password' => $input['password'],
        ]);

        $user = $guard->user();

        if (! $authenticated
            || $user->isStaff() !== ($input['area'] === 'staff')
            || (! $user->isStaff() && $user->portal_access_disabled_at !== null)
        ) {
            return response()->json(['message' => 'These sign-in details are incorrect.'], 401);
        }

        $token = $user->createToken('crm-web', ['*'], now()->addMinutes(config('sanctum.expiration')));

        return response()->json([
            'token' => $token->plainTextToken,
            'user' => new UserResource($user),
        ])->header('Cache-Control', 'no-store');
    }

    public function me(Request $request): UserResource
    {
        return new UserResource($request->user());
    }

    public function logout(Request $request): Response
    {
        $request->user()->currentAccessToken()->delete();

        return response()->noContent();
    }
}
