<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Models\CrmSetting;
use App\Models\CustomerFile;
use App\Support\UploadTypes;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * The file types people may upload. Everyone signed in can read the list (forms use it to filter
 * the file picker); only administrators change it.
 */
class UploadTypesController extends Controller
{
    public function show(Request $request): JsonResponse
    {
        return response()->json(['data' => $this->present($request->user()?->role === UserRole::Admin)]);
    }

    public function update(Request $request): JsonResponse
    {
        abort_unless($request->user()->role === UserRole::Admin, 403);
        $input = $request->validate([
            'types' => ['required', 'array', 'min:1'],
            'types.*' => ['string', 'distinct', Rule::in(array_keys(UploadTypes::CATALOGUE))],
        ], ['types.required' => 'Choose at least one file type.', 'types.min' => 'Choose at least one file type.', 'types.*.in' => 'Choose file types from the list.']);

        $types = array_values(array_intersect(array_keys(UploadTypes::CATALOGUE), $input['types']));
        CrmSetting::write(UploadTypes::KEY, $types, $request->user()->id);

        return response()->json(['data' => $this->present(true)]);
    }

    /** @return array<string, mixed> */
    private function present(bool $admin): array
    {
        $data = ['types' => UploadTypes::allowed(), 'max_kb' => CustomerFile::MAX_KB];
        if ($admin) {
            $groups = [];
            foreach (UploadTypes::CATALOGUE as $type => $group) {
                $groups[$group][] = $type;
            }
            $data['catalogue'] = array_map(fn (string $group, array $types): array => ['group' => $group, 'types' => $types], array_keys($groups), $groups);
        }

        return $data;
    }
}
