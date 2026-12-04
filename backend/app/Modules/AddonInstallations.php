<?php

namespace App\Modules;

use App\Models\ModuleInstallation;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class AddonInstallations
{
    public function __construct(private readonly AddonRegistry $registry) {}

    /** @return Collection<string, ModuleInstallation> */
    public function records(): Collection
    {
        return ModuleInstallation::query()->whereIn('module_key', array_keys($this->registry->all()))->get()->keyBy('module_key');
    }

    public function enabled(string $key, Collection $records): bool
    {
        foreach ($this->registry->installOrder($key) as $required) {
            if ($records->get($required)?->installed_at === null) {
                return false;
            }
        }

        return true;
    }

    /** @return list<string> */
    public function usedBy(string $key, Collection $records): array
    {
        $names = [];
        foreach ($this->registry->all() as $candidate => $module) {
            if ($candidate !== $key && $records->get($candidate)?->installed_at
                && in_array($key, $this->registry->installOrder($candidate), true)) {
                $names[] = $module['name'];
            }
        }

        return $names;
    }

    public function install(string $key, ?callable $configure = null): void
    {
        DB::transaction(function () use ($key, $configure): void {
            $records = $this->lockedRecords();
            if ($configure !== null) {
                $configure();
            }
            foreach ($this->registry->installOrder($key) as $required) {
                $record = $records->get($required);
                if ($record->installed_at === null) {
                    $record->installed_at = now();
                    $record->save();
                }
            }
        }, 3);
    }

    public function uninstall(string $key): void
    {
        DB::transaction(function () use ($key): void {
            $records = $this->lockedRecords();
            $dependents = $this->usedBy($key, $records);
            if ($dependents !== []) {
                throw ValidationException::withMessages([
                    'dependency' => 'Uninstall '.implode(', ', $dependents).' first.',
                ]);
            }
            $record = $records->get($key);
            if ($record->installed_at !== null) {
                $record->installed_at = null;
                $record->save();
            }
        }, 3);
    }

    private function lockedRecords(): Collection
    {
        $keys = array_keys($this->registry->all());
        sort($keys);
        $now = now();

        // Lock in one order to serialize installs and removals across the dependency graph.
        foreach ($keys as $key) {
            ModuleInstallation::query()->insertOrIgnore(['module_key' => $key, 'created_at' => $now, 'updated_at' => $now]);
        }

        return ModuleInstallation::query()->whereIn('module_key', $keys)->orderBy('module_key')->lockForUpdate()->get()->keyBy('module_key');
    }
}
