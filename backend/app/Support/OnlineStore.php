<?php

namespace App\Support;

use App\Modules\AddonInstallations;
use App\Modules\AddonRegistry;

/** Whether the online store add-on is on, and its note for customers. */
final class OnlineStore
{
    /** @return array{enabled: bool, intro: ?string} */
    public static function settings(): array
    {
        $installations = app(AddonInstallations::class);
        $registry = app(AddonRegistry::class);
        $records = $installations->records();
        if (! $installations->enabled(AddonRegistry::ONLINE_STORE, $records)) {
            return ['enabled' => false, 'intro' => null];
        }
        $values = $registry->values($registry->resolve(AddonRegistry::ONLINE_STORE), $records->get(AddonRegistry::ONLINE_STORE)?->settings);

        return ['enabled' => true, 'intro' => filled($values['intro'] ?? null) ? (string) $values['intro'] : null];
    }

    public static function enabled(): bool
    {
        return self::settings()['enabled'];
    }
}
