<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Models\CrmNotification;
use App\Models\Lead;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

/** Imports leads from a spreadsheet saved as CSV. Administrators only. */
class LeadImportController extends Controller
{
    public const MAX_ROWS = 2000;

    /** Column headings we recognise, lower-cased, mapped to lead fields. */
    private const HEADINGS = [
        'name' => 'name', 'full name' => 'name', 'lead name' => 'name', 'contact name' => 'name',
        'email' => 'email', 'email address' => 'email', 'e-mail' => 'email',
        'phone' => 'phone', 'phonenumber' => 'phone', 'phone number' => 'phone', 'mobile' => 'phone',
        'company' => 'company', 'business' => 'company',
        'title' => 'title', 'position' => 'title', 'job title' => 'title',
        'website' => 'website',
        'address' => 'address', 'street' => 'address', 'street address' => 'address',
        'city' => 'city', 'state' => 'state', 'province' => 'state',
        'zip' => 'zip', 'zip code' => 'zip', 'postal code' => 'zip', 'postcode' => 'zip',
        'country' => 'country',
        'description' => 'description', 'notes' => 'description', 'note' => 'description', 'message' => 'description',
        'value' => 'value', 'lead value' => 'value', 'amount' => 'value',
        'tags' => 'tags',
    ];

    public function store(Request $request): JsonResponse
    {
        Gate::authorize('manage-crm');
        $input = $request->validate([
            'file' => ['required', 'file', 'max:2048', 'mimetypes:text/plain,text/csv,application/csv,application/vnd.ms-excel'],
            'status' => ['required', 'string', Rule::exists('lead_statuses', 'key')],
            'source' => ['required', 'string', Rule::exists('lead_sources', 'key')],
            'assigned_to' => ['nullable', 'integer', Rule::exists('users', 'id')
                ->whereIn('role', [UserRole::Admin->value, UserRole::Staff->value])->whereNull('disabled_at')],
            'skip_duplicates' => ['sometimes', 'boolean'],
            'dry_run' => ['sometimes', 'boolean'],
        ]);

        [$columns, $rows] = $this->read($request->file('file')->getRealPath());
        abort_if(! in_array('name', $columns, true), 422, 'The file needs a "Name" column.');
        abort_if(count($rows) > self::MAX_ROWS, 422, 'Import up to '.self::MAX_ROWS.' leads at a time.');

        $skipDuplicates = (bool) ($input['skip_duplicates'] ?? true);
        $known = $skipDuplicates ? Lead::query()->whereNotNull('email')->pluck('email')->map(fn ($email) => Str::lower($email))->flip()->all() : [];
        $ready = [];
        $skipped = [];
        foreach ($rows as $line => $cells) {
            $values = [];
            foreach ($columns as $index => $field) {
                if ($field !== null && trim((string) ($cells[$index] ?? '')) !== '') {
                    $values[$field] = trim((string) $cells[$index]);
                }
            }
            if ($values === []) {
                continue;
            }
            [$lead, $error] = $this->lead($values);
            if ($error === null && $skipDuplicates && isset($lead['email'])) {
                $email = Str::lower($lead['email']);
                $error = isset($known[$email]) ? 'A lead with this email already exists.' : null;
                $known[$email] = true;
            }
            if ($error !== null) {
                $skipped[] = ['row' => $line, 'name' => Str::limit($values['name'] ?? '', 60), 'reason' => $error];
            } else {
                $ready[] = $lead;
            }
        }

        $created = 0;
        if (! ($input['dry_run'] ?? false) && $ready !== []) {
            $user = $request->user();
            DB::transaction(function () use ($ready, $input, $user, &$created): void {
                foreach ($ready as $values) {
                    $lead = new Lead($values + ['status' => $input['status'], 'source' => $input['source']]);
                    $lead->created_by = $user->id;
                    $lead->save();
                    if ($input['assigned_to'] ?? null) {
                        $lead->assignees()->attach($input['assigned_to']);
                    }
                    $created++;
                }
            });
            if ($created > 0 && ($input['assigned_to'] ?? null)) {
                CrmNotification::send([$input['assigned_to']], $user, 'lead.assigned', "{$user->name} assigned you {$created} imported ".Str::plural('lead', $created), null, '/admin/leads');
            }
        }

        return response()->json(['data' => [
            'dry_run' => (bool) ($input['dry_run'] ?? false),
            'ready' => count($ready),
            'created' => $created,
            'skipped' => array_slice($skipped, 0, 200),
            'skipped_count' => count($skipped),
            'columns' => array_values(array_unique(array_filter($columns))),
        ]]);
    }

    /** @return array{0: list<?string>, 1: array<int, list<string>>} lead field per column, and rows keyed by their line number */
    private function read(string $path): array
    {
        $handle = fopen($path, 'r');
        $first = (string) fgets($handle);
        rewind($handle);
        // Spreadsheets saved for Europe often use semicolons.
        $delimiter = substr_count($first, ';') > substr_count($first, ',') ? ';' : ',';
        $heading = fgetcsv($handle, 0, $delimiter, '"', '') ?: [];
        $columns = array_map(function ($title) {
            $key = Str::lower(trim(preg_replace('/^\xEF\xBB\xBF/', '', (string) $title)));

            return self::HEADINGS[$key] ?? null;
        }, $heading);
        $rows = [];
        $line = 1;
        while (($cells = fgetcsv($handle, 0, $delimiter, '"', '')) !== false) {
            $line++;
            if (count($rows) > self::MAX_ROWS) {
                break;
            }
            $rows[$line] = array_map(fn ($cell) => mb_check_encoding((string) $cell, 'UTF-8') ? (string) $cell : mb_convert_encoding((string) $cell, 'UTF-8', 'Windows-1252'), $cells);
        }
        fclose($handle);

        return [$columns, $rows];
    }

    /** @return array{0: array<string, mixed>, 1: ?string} */
    private function lead(array $values): array
    {
        if (isset($values['value'])) {
            $amount = preg_replace('/[$,\s]/', '', $values['value']);
            if (! preg_match('/^\d{1,9}(\.\d{1,2})?$/', $amount)) {
                return [[], 'Value must be an amount like 12500 or 12,500.50.'];
            }
            $values['value_cents'] = (int) round(((float) $amount) * 100);
        }
        unset($values['value']);
        if (isset($values['tags'])) {
            $values['tags'] = array_values(array_unique(array_slice(array_filter(array_map(fn ($tag) => Str::limit(trim($tag), 40, ''), preg_split('/[,;|]/', $values['tags']))), 0, 20)));
        }
        $validator = Validator::make($values, ['name' => ['required', 'string', 'max:255']] + LeadController::detailRules());
        if ($validator->fails()) {
            return [[], $validator->errors()->first()];
        }

        return [$validator->validated(), null];
    }
}
