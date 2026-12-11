<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Models\CustomerAccount;
use App\Support\AccountStatement;
use App\Support\Permissions;
use App\Support\PortalPermissions;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;

/**
 * Customer account statements. Staff who can see sales read any customer's; a portal contact with
 * the Invoices right reads their own account's.
 */
class AccountStatementController extends Controller
{
    public function show(Request $request, int $customer): JsonResponse
    {
        Gate::authorize(Permissions::SALES_VIEW);
        $account = CustomerAccount::query()->findOrFail($customer);

        return response()->json(['data' => AccountStatement::build($account, ...$this->range($request))]);
    }

    public function portal(Request $request): JsonResponse
    {
        $user = $request->user();
        abort_unless($user->role === UserRole::Customer && $user->customer_account_id !== null && $user->hasPortalPermission(PortalPermissions::INVOICES), 403);
        $account = CustomerAccount::query()->findOrFail($user->customer_account_id);

        return response()->json(['data' => AccountStatement::build($account, ...$this->range($request))]);
    }

    /** @return array{0: CarbonImmutable, 1: CarbonImmutable} */
    private function range(Request $request): array
    {
        $input = $request->validate([
            'from' => ['required', 'date_format:Y-m-d'],
            'to' => ['required', 'date_format:Y-m-d', 'after_or_equal:from'],
        ]);
        $from = CarbonImmutable::parse($input['from']);
        $to = CarbonImmutable::parse($input['to']);
        abort_if($from->diffInDays($to) > 3660, 422, 'Choose a range of up to ten years.');

        return [$from, $to];
    }
}
