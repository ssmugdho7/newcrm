<?php

namespace App\Support;

/**
 * What one customer contact may open in the portal. The legacy CRM keeps the same six rights per
 * contact (contact_permissions), so a site worker can follow a project without seeing invoices.
 * Contracts and proposals are carried over from legacy data for when those portal pages exist.
 */
final class PortalPermissions
{
    public const INVOICES = 'invoices';

    public const ESTIMATES = 'estimates';

    public const CONTRACTS = 'contracts';

    public const PROPOSALS = 'proposals';

    public const SUPPORT = 'support';

    public const PROJECTS = 'projects';

    /** @return array<string, string> key => label, in the order staff see them */
    public static function catalog(): array
    {
        return [
            self::PROJECTS => 'Projects, tasks and milestones',
            self::INVOICES => 'Invoices and payments',
            self::ESTIMATES => 'Estimates',
            self::SUPPORT => 'Support tickets',
            self::CONTRACTS => 'Contracts',
            self::PROPOSALS => 'Proposals',
        ];
    }

    /** @return list<string> */
    public static function keys(): array
    {
        return array_keys(self::catalog());
    }

    /** Sales document kind => the right that opens it. */
    public const DOCUMENT_KINDS = ['invoice' => self::INVOICES, 'estimate' => self::ESTIMATES];

    /**
     * @param  iterable<mixed>|null  $values
     * @return list<string>
     */
    public static function normalize(?iterable $values): array
    {
        $given = [];
        foreach ($values ?? [] as $value) {
            if (is_string($value)) {
                $given[] = $value;
            }
        }

        return array_values(array_intersect(self::keys(), $given));
    }
}
