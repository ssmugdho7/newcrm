<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Models\ModuleInstallation;
use App\Modules\AddonInstallations;
use App\Modules\AddonRegistry;
use App\Services\Hosting\HostingSetup;
use App\Support\ModuleLock;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class AddonController extends Controller
{
    public function __construct(
        private readonly AddonRegistry $registry,
        private readonly AddonInstallations $installations,
        private readonly HostingSetup $hosting,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $this->requireAdmin($request);

        $modules = $this->registry->all();
        $installations = $this->installations->records();
        $data = [];
        foreach ($modules as $key => $module) {
            $data[] = $this->resource($key, $module, $installations);
        }

        return response()->json(['data' => $data]);
    }

    public function install(Request $request, string $key): JsonResponse
    {
        $this->requireAdmin($request);
        $module = $this->registry->resolve($key);

        abort_if($module['dependency_only'] ?? false, 409, 'Install the add-on that requires this dependency.');
        $configure = null;
        if (($module['provider'] ?? null) === 'cpanel') {
            $existing = $this->hosting->connection();
            $candidate = $request->hasAny(['username', 'token']) || $existing === null
                ? $this->hosting->verify($request)
                : $this->hosting->check($existing);
            $configure = fn () => $this->hosting->save($candidate);
        }

        $this->installations->install($key, $configure);

        return response()->json(['data' => $this->resource($key, $module, $this->installations->records())]);
    }

    public function testConnection(Request $request, string $key): JsonResponse
    {
        $this->requireAdmin($request);
        $module = $this->registry->resolve($key);
        abort_unless(($module['provider'] ?? null) === 'cpanel', 404);
        abort_unless($this->installations->enabled($key, $this->installations->records()), 404);

        $connection = $this->hosting->connection();
        abort_if($connection === null, 409, 'Enter cPanel credentials before testing the connection.');
        $this->hosting->check($connection);

        return response()->json(['data' => ['connected' => true]]);
    }

    public function uninstall(Request $request, string $key): JsonResponse
    {
        $this->requireAdmin($request);
        $module = $this->registry->resolve($key);

        if ($request->input('confirmation') !== 'DELETE') {
            throw ValidationException::withMessages(['confirmation' => 'Type DELETE exactly to uninstall this module.']);
        }

        $this->installations->uninstall($key);

        return response()->json(['data' => $this->resource($key, $module, $this->installations->records())]);
    }

    public function configure(Request $request, string $key): JsonResponse
    {
        $this->requireAdmin($request);
        $module = $this->registry->resolve($key);
        abort_if($module['fields'] === [], 409);
        $settings = $request->validate($this->registry->validationRules($module))['settings'];

        DB::transaction(function () use ($key, $module, $settings): void {
            $record = ModuleInstallation::query()->lockForUpdate()->find($key);
            abort_if($record?->installed_at === null, 409, 'Install this module before saving settings.');

            $record->settings = $this->registry->values($module, $settings);
            $record->save();

        }, 3);

        return response()->json(['data' => $this->resource($key, $module, $this->installations->records())]);
    }

    public function navigation(Request $request): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);
        $modules = $this->registry->all();
        $records = $this->installations->records();
        $data = [];
        foreach ($modules as $key => $module) {
            if (! $module['href'] || ! $this->installations->enabled($key, $records)
                || (($module['admin_only'] ?? false) && $request->user()->role !== UserRole::Admin)) {
                continue;
            }
            $data[] = ['href' => $module['href'], 'label' => $key === AddonRegistry::HOSTING ? 'Hosting' : $module['name']];
        }

        return response()->json(['data' => $data, 'open' => ModuleLock::open()]);
    }

    public function workspaceNotice(Request $request): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);

        $notice = $this->installedValues('workspace-notice');

        return response()->json(['data' => $notice && $notice['message'] ? $notice : null]);
    }

    public function quickResources(Request $request): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);

        $resources = $this->installedValues('quick-resources');
        abort_if($resources === null, 404);

        return response()->json(['data' => $resources]);
    }

    private function installedValues(string $key): ?array
    {
        $records = $this->installations->records();

        return $this->installations->enabled($key, $records)
            ? $this->registry->values($this->registry->resolve($key), $records->get($key)->settings)
            : null;
    }

    private function requireAdmin(Request $request): void
    {
        abort_unless($request->user()->role === UserRole::Admin, 403);
    }

    private function resource(string $key, array $module, Collection $records): array
    {
        $installation = $records->get($key);
        $installed = $this->installations->enabled($key, $records);
        $provider = $module['provider'] ?? null;
        $connection = $provider === 'cpanel' ? $this->hosting->connection() : null;
        $fields = [];
        foreach ($module['fields'] as $fieldKey => $field) {
            unset($field['default'], $field['required_with']);
            $fields[] = ['key' => $fieldKey, ...$field];
        }

        return [
            'key' => $key,
            'name' => $module['name'],
            'description' => $module['description'],
            'href' => $module['href'],
            'installed' => $installed,
            'dependency_only' => $module['dependency_only'] ?? false,
            'requires' => array_map(fn (string $required): array => [
                'key' => $required,
                'name' => $this->registry->resolve($required)['name'],
                'installed' => $this->installations->enabled($required, $records),
            ], array_values(array_diff($this->registry->installOrder($key), [$key]))),
            'used_by' => $this->installations->usedBy($key, $records),
            'provider' => $provider === null ? null : [
                'origin' => $this->hosting->origin(),
                'configured' => $connection !== null,
                'username' => $connection?->username,
            ],
            'fields' => $fields,
            'settings' => $this->registry->values($module, $installation?->settings),
        ];
    }
}
