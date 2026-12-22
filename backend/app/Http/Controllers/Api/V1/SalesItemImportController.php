<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\SalesItem;
use App\Models\SalesItemGroup;
use App\Support\CsvTable;
use App\Support\Permissions;
use App\Support\Phrases;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

/**
 * Imports price list items from a spreadsheet saved as CSV (legacy "Import items"). Needs sales.manage.
 * Check the file first (dry run), then import. Unknown groups are created; matching items are skipped or updated.
 */
class SalesItemImportController extends Controller
{
    public const MAX_ROWS = 2000;

    private const HEADINGS = [
        'description' => 'description', 'item' => 'description', 'name' => 'description', 'item name' => 'description', 'product' => 'description', 'service' => 'description',
        'long description' => 'long_description', 'long_description' => 'long_description', 'details' => 'long_description', 'notes' => 'long_description',
        'rate' => 'rate', 'price' => 'rate', 'unit price' => 'rate', 'amount' => 'rate', 'cost' => 'rate',
        'unit' => 'unit', 'uom' => 'unit', 'unit of measure' => 'unit',
        'group' => 'group', 'group name' => 'group', 'category' => 'group', 'item group' => 'group',
    ];

    public function store(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $input = $request->validate([
            'file' => ['required', 'file', 'max:2048', 'mimetypes:text/plain,text/csv,application/csv,application/vnd.ms-excel'],
            'existing' => ['required', Rule::in(['skip', 'update'])],
            'dry_run' => ['sometimes', 'boolean'],
        ]);
        [$columns, $rows] = CsvTable::read($request->file('file')->getRealPath(), self::HEADINGS, self::MAX_ROWS);
        abort_if(! in_array('description', $columns, true) || ! in_array('rate', $columns, true), 422, 'The file needs a "Description" column and a "Rate" column.');
        abort_if(count($rows) > self::MAX_ROWS, 422, 'Import up to '.self::MAX_ROWS.' items at a time.');

        $known = SalesItem::query()->get(['id', 'description'])->mapWithKeys(fn (SalesItem $item) => [Str::lower($item->description) => $item->id])->all();
        $groups = SalesItemGroup::query()->pluck('id', 'name')->mapWithKeys(fn ($id, $name) => [Str::lower($name) => $id])->all();
        $new = [];
        $updates = [];
        $skipped = [];
        $newGroups = [];
        $seen = [];
        foreach ($rows as $line => $cells) {
            $values = CsvTable::values($columns, $cells);
            if ($values === []) {
                continue;
            }
            [$item, $error] = $this->item($values);
            $key = Str::lower($item['description'] ?? '');
            if ($error === null && isset($seen[$key])) {
                $error = "The same item is on row {$seen[$key]} too.";
            }
            if ($error === null && isset($known[$key]) && $input['existing'] === 'skip') {
                $error = 'This item is already in the price list.';
            }
            if ($error !== null) {
                $skipped[] = ['row' => $line, 'name' => Str::limit($values['description'] ?? '', 60), 'reason' => Phrases::error($error)];

                continue;
            }
            $seen[$key] = $line;
            if ($item['group'] !== null && ! isset($groups[Str::lower($item['group'])])) {
                $newGroups[Str::lower($item['group'])] = $item['group'];
            }
            if (isset($known[$key])) {
                $updates[$known[$key]] = $item;
            } else {
                $new[] = $item;
            }
        }

        $dryRun = (bool) ($input['dry_run'] ?? false);
        if (! $dryRun && ($new !== [] || $updates !== [])) {
            $user = $request->user();
            DB::transaction(function () use ($new, $updates, $newGroups, &$groups, $user): void {
                foreach ($newGroups as $key => $name) {
                    $groups[$key] = SalesItemGroup::query()->create(['name' => $name])->id;
                }
                $group = fn (array $item): ?int => $item['group'] === null ? null : $groups[Str::lower($item['group'])];
                foreach ($new as $item) {
                    SalesItem::query()->create(['description' => $item['description'], 'long_description' => $item['long_description'], 'unit' => $item['unit'],
                        'rate_cents' => $item['rate_cents'], 'sales_item_group_id' => $group($item), 'active' => true, 'created_by' => $user->id]);
                }
                foreach ($updates as $id => $item) {
                    // Only the columns in the file change; a blank cell keeps what is there.
                    $changes = array_filter(['long_description' => $item['long_description'], 'unit' => $item['unit'], 'sales_item_group_id' => $group($item)], fn ($value) => $value !== null);
                    SalesItem::query()->whereKey($id)->update(['rate_cents' => $item['rate_cents'], 'active' => true] + $changes);
                }
            });
        }

        return response()->json(['data' => [
            'dry_run' => $dryRun,
            'new' => count($new),
            'updated' => count($updates),
            'new_groups' => array_values($newGroups),
            'skipped' => array_slice($skipped, 0, 200),
            'skipped_count' => count($skipped),
            'columns' => array_values(array_unique(array_filter($columns))),
        ]]);
    }

    /** @return array{0: array<string, mixed>, 1: ?string} */
    private function item(array $values): array
    {
        $description = $values['description'] ?? '';
        if ($description === '') {
            return [[], 'The description is empty.'];
        }
        if (mb_strlen($description) > 200) {
            return [['description' => $description], 'The description is longer than 200 characters.'];
        }
        $amount = preg_replace('/[$,\s]/', '', $values['rate'] ?? '');
        if (! preg_match('/^\d{1,7}(\.\d{1,2})?$/', $amount)) {
            return [['description' => $description], 'Rate must be an amount like 125 or 1,250.50.'];
        }

        return [[
            'description' => $description,
            'long_description' => isset($values['long_description']) ? Str::limit($values['long_description'], 2000, '') : null,
            'unit' => isset($values['unit']) ? Str::limit($values['unit'], 40, '') : null,
            'rate_cents' => (int) round(((float) $amount) * 100),
            'group' => isset($values['group']) ? Str::limit($values['group'], 120, '') : null,
        ], null];
    }
}
