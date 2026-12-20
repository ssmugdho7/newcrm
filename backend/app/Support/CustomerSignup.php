<?php

namespace App\Support;

use App\Modules\AddonInstallations;
use App\Modules\AddonRegistry;

/** Whether customers may create their own portal account (the "Customer sign-up" add-on), and its note. */
final class CustomerSignup
{
    /** @return array{enabled: bool, intro: ?string} */
    public static function settings(): array
    {
        $installations = app(AddonInstallations::class);
        $registry = app(AddonRegistry::class);
        $records = $installations->records();
        if (! $installations->enabled(AddonRegistry::CUSTOMER_SIGNUP, $records)) {
            return ['enabled' => false, 'intro' => null];
        }
        $values = $registry->values($registry->resolve(AddonRegistry::CUSTOMER_SIGNUP), $records->get(AddonRegistry::CUSTOMER_SIGNUP)?->settings);

        return ['enabled' => true, 'intro' => filled($values['intro'] ?? null) ? (string) $values['intro'] : null];
    }

    public static function enabled(): bool
    {
        return self::settings()['enabled'];
    }
}
