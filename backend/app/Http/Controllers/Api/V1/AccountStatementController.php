<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Models\CustomerAccount;
use App\Notifications\StatementMail;
use App\Support\AccountStatement;
use App\Support\Permissions;
use App\Support\PortalPermissions;
use App\Support\StatementPdf;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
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

    public function pdf(Request $request, int $customer): Response
    {
        Gate::authorize(Permissions::SALES_VIEW);
        $account = CustomerAccount::query()->findOrFail($customer);

        return response(StatementPdf::render($account, ...$this->range($request)), 200, [
            'Content-Type' => 'application/pdf',
            'Content-Disposition' => 'attachment; filename="'.StatementPdf::filename($account).'"',
            'Cache-Control' => 'private, no-store',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    /** Emails the statement, with its PDF, to the chosen contacts. */
    public function send(Request $request, int $customer): JsonResponse
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        [$from, $to] = $this->range($request);
        $input = $request->validate([
            'contact_ids' => ['required', 'array', 'list', 'max:50'],
            'contact_ids.*' => ['integer', 'distinct'],
            'cc' => ['sometimes', 'array', 'list', 'max:10'],
            'cc.*' => ['email', 'max:254', 'distinct'],
            'message' => ['nullable', 'string', 'max:5000'],
        ]);
        $account = CustomerAccount::query()->findOrFail($customer);
        $contacts = $account->contacts()->whereNotNull('email')->whereKey($input['contact_ids'])->get();
        abort_if($contacts->isEmpty(), 409, 'Choose a contact of this customer who has an email address.');
        foreach ($contacts as $index => $contact) {
            // Copies go with the first email only, so nobody gets the same one several times.
            $contact->notify(new StatementMail($account, $from->toDateString(), $to->toDateString(), $input['message'] ?? null, $index === 0 ? ($input['cc'] ?? []) : []));
        }

        return response()->json(['data' => ['sent' => $contacts->count()]]);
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
