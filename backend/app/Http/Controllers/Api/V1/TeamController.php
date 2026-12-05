<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Models\EmployeeRecord;
use App\Models\EmployeeRecordReveal;
use App\Models\User;
use App\Support\Permissions;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\StreamedResponse;

/** Team and payroll: employment details, hours from the timesheet and estimated gross pay (hr.manage). */
class TeamController extends Controller
{
    private const ZONE = 'America/New_York';

    public function index(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::HR_MANAGE);
        [$from, $to] = $this->period($request);

        return response()->json(['data' => $this->rows($from, $to), 'period' => ['from' => $from->toDateString(), 'to' => $to->toDateString()]]);
    }

    /** Hours and estimated gross pay per person for the period, as CSV for the payroll provider. */
    public function export(Request $request): StreamedResponse
    {
        Gate::authorize(Permissions::HR_MANAGE);
        [$from, $to] = $this->period($request);
        $rows = $this->rows($from, $to);

        return response()->streamDownload(function () use ($rows): void {
            $out = fopen('php://output', 'wb');
            fputcsv($out, ['Name', 'Email', 'Job title', 'Type', 'Pay type', 'Rate', 'Hours', 'Estimated gross'], escape: '');
            foreach ($rows as $row) {
                fputcsv($out, array_map(fn ($value) => is_string($value) && preg_match('/^[=+\-@\t\r]/', $value) ? "'".$value : $value, [
                    $row['name'], $row['email'], $row['job_title'] ?? '', $row['employment_type'] ?? '', $row['pay_type'] ?? '',
                    $row['pay_rate_cents'] === null ? '' : number_format($row['pay_rate_cents'] / 100, 2, '.', ''),
                    number_format($row['minutes'] / 60, 2, '.', ''),
                    $row['estimated_gross_cents'] === null ? '' : number_format($row['estimated_gross_cents'] / 100, 2, '.', ''),
                ]), escape: '');
            }
            fclose($out);
        }, "payroll-{$from->toDateString()}-to-{$to->toDateString()}.csv", ['Content-Type' => 'text/csv; charset=UTF-8', 'Cache-Control' => 'private, no-store']);
    }

    public function show(int $member): JsonResponse
    {
        Gate::authorize(Permissions::HR_MANAGE);
        $user = $this->member($member);

        return response()->json(['data' => $this->present($user, $user->employeeRecord)]);
    }

    public function update(Request $request, int $member): JsonResponse
    {
        Gate::authorize(Permissions::HR_MANAGE);
        $user = $this->member($member);
        $input = $request->validate([
            'revision' => ['nullable', 'integer', 'min:1'],
            'job_title' => ['nullable', 'string', 'max:120'],
            'employment_type' => ['required', Rule::in(EmployeeRecord::TYPES)],
            'pay_type' => ['required', Rule::in(EmployeeRecord::PAY_TYPES)],
            'pay_rate_cents' => ['nullable', 'integer', 'between:0,100000000'],
            'start_date' => ['nullable', 'date_format:Y-m-d'],
            'end_date' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:start_date'],
            'phone' => ['nullable', 'string', 'max:50'],
            'emergency_contact' => ['nullable', 'string', 'max:200'],
            'address' => ['nullable', 'string', 'max:500'],
            'bank_name' => ['nullable', 'string', 'max:120'],
            'tax_id' => ['nullable', 'string', 'max:40', 'regex:/^[0-9A-Za-z\- ]+$/'],
            'bank_routing' => ['nullable', 'string', 'max:20', 'regex:/^[0-9\- ]+$/'],
            'bank_account' => ['nullable', 'string', 'max:40', 'regex:/^[0-9A-Za-z\- ]+$/'],
            'clear' => ['sometimes', 'array'],
            'clear.*' => [Rule::in(EmployeeRecord::SECRET)],
            'notes' => ['nullable', 'string', 'max:3000'],
        ]);
        DB::transaction(function () use ($user, $input): void {
            $record = EmployeeRecord::query()->where('user_id', $user->id)->lockForUpdate()->first() ?? new EmployeeRecord;
            if ($record->exists && (int) ($input['revision'] ?? 0) !== $record->revision) {
                abort(409, 'These details changed. Refresh before saving again.');
            }
            $plain = fn (?string $value) => filled($value) ? trim($value) : null;
            $values = [
                'user_id' => $user->id,
                'job_title' => $plain($input['job_title'] ?? null), 'employment_type' => $input['employment_type'], 'pay_type' => $input['pay_type'],
                'pay_rate_cents' => $input['pay_rate_cents'] ?? null, 'start_date' => $input['start_date'] ?? null, 'end_date' => $input['end_date'] ?? null,
                'phone' => $plain($input['phone'] ?? null), 'emergency_contact' => $plain($input['emergency_contact'] ?? null),
                'address' => $plain($input['address'] ?? null), 'bank_name' => $plain($input['bank_name'] ?? null), 'notes' => $plain($input['notes'] ?? null),
                'revision' => $record->exists ? $record->revision + 1 : 1,
            ];
            // Secret fields are never sent back to the browser, so a blank field keeps the stored value.
            foreach (EmployeeRecord::SECRET as $field) {
                if (in_array($field, $input['clear'] ?? [], true)) {
                    $values[$field] = null;
                } elseif (filled($input[$field] ?? null)) {
                    $values[$field] = trim($input[$field]);
                }
            }
            $record->forceFill($values)->save();
        }, 3);

        return response()->json(['data' => $this->present($user, $user->fresh()->employeeRecord)]);
    }

    /** Returns one full secret value and records who looked. */
    public function reveal(Request $request, int $member): JsonResponse
    {
        Gate::authorize(Permissions::HR_MANAGE);
        $field = $request->validate(['field' => ['required', Rule::in(EmployeeRecord::SECRET)]])['field'];
        $record = $this->member($member)->employeeRecord;
        if ($record === null || blank($record->{$field})) {
            throw ValidationException::withMessages(['field' => 'Nothing is stored for that field.']);
        }
        EmployeeRecordReveal::create(['employee_record_id' => $record->id, 'viewer_id' => $request->user()->id, 'field' => $field]);

        return response()->json(['data' => ['field' => $field, 'value' => $record->{$field}]]);
    }

    private function member(int $id): User
    {
        return User::query()->whereIn('role', [UserRole::Admin, UserRole::Staff])->with('employeeRecord')->findOrFail($id);
    }

    /** @return array{0: CarbonImmutable, 1: CarbonImmutable} */
    private function period(Request $request): array
    {
        $input = $request->validate([
            'from' => ['nullable', 'date_format:Y-m-d'],
            'to' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:from'],
        ]);
        $today = CarbonImmutable::now(self::ZONE)->startOfDay();
        $from = isset($input['from']) ? CarbonImmutable::parse($input['from'], self::ZONE) : $today->startOfWeek()->subWeek();
        $to = isset($input['to']) ? CarbonImmutable::parse($input['to'], self::ZONE) : $from->addDays(13);
        if ($from->diffInDays($to) > 92) {
            throw ValidationException::withMessages(['to' => 'Choose a period of up to 3 months.']);
        }

        return [$from, $to];
    }

    /** @return list<array<string, mixed>> */
    private function rows(CarbonImmutable $from, CarbonImmutable $to): array
    {
        $minutes = DB::table('time_entries')->whereNull('deleted_at')->whereNotNull('minutes')
            ->where('started_at', '>=', $from->utc())->where('started_at', '<', $to->addDay()->utc())
            ->groupBy('user_id')->pluck(DB::raw('SUM(minutes) as total'), 'user_id');
        $people = User::query()->whereIn('role', [UserRole::Admin, UserRole::Staff])->with('employeeRecord')->orderBy('name')->get();

        return $people->map(function (User $user) use ($minutes): array {
            $record = $user->employeeRecord;
            $worked = (int) ($minutes[$user->id] ?? 0);
            $hourly = $record?->pay_type === 'hourly' && $record->pay_rate_cents !== null;

            return [
                'id' => $user->id, 'name' => $user->name, 'email' => $user->email, 'disabled' => $user->disabled_at !== null,
                'job_title' => $record?->job_title, 'employment_type' => $record?->employment_type, 'pay_type' => $record?->pay_type,
                'pay_rate_cents' => $record?->pay_rate_cents, 'minutes' => $worked,
                'estimated_gross_cents' => $hourly ? (int) round($worked * $record->pay_rate_cents / 60) : null,
                'has_record' => $record !== null,
            ];
        })->filter(fn (array $row) => ! $row['disabled'] || $row['minutes'] > 0)->values()->all();
    }

    /** @return array<string, mixed> */
    private function present(User $user, ?EmployeeRecord $record): array
    {
        return [
            'id' => $user->id, 'name' => $user->name, 'email' => $user->email, 'role' => $user->role->value, 'disabled' => $user->disabled_at !== null,
            'record' => $record === null ? null : [
                'revision' => $record->revision, 'job_title' => $record->job_title, 'employment_type' => $record->employment_type,
                'pay_type' => $record->pay_type, 'pay_rate_cents' => $record->pay_rate_cents,
                'start_date' => $record->start_date?->toDateString(), 'end_date' => $record->end_date?->toDateString(),
                'phone' => $record->phone, 'emergency_contact' => $record->emergency_contact, 'address' => $record->address,
                'bank_name' => $record->bank_name, 'notes' => $record->notes,
                'tax_id' => EmployeeRecord::mask($record->tax_id), 'bank_routing' => EmployeeRecord::mask($record->bank_routing),
                'bank_account' => EmployeeRecord::mask($record->bank_account),
                'reveals' => $record->reveals()->with('viewer:id,name')->latest('id')->limit(10)->get()
                    ->map(fn (EmployeeRecordReveal $reveal) => ['field' => $reveal->field, 'by' => $reveal->viewer?->name, 'at' => $reveal->created_at?->toIso8601String()])->all(),
            ],
        ];
    }
}
