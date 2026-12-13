<?php

namespace App\Support;

use App\Models\User;

/** The overview's widgets, which ones a person may have, and their saved order and hidden list. */
final class DashboardLayout
{
    /** Default order. Unpaid invoices need the "See sales and finance" grant. */
    public const WIDGETS = [
        'announcements' => 'Announcements',
        'lead_totals' => 'Lead totals',
        'pipeline_mix' => 'Pipeline mix',
        'my_todos' => 'My to-dos',
        'my_tasks' => 'My open tasks',
        'coming_up' => 'Coming up this week',
        'unpaid_invoices' => 'Unpaid invoices',
        'world_clocks' => 'World clocks',
        'recent_leads' => 'Recent leads',
    ];

    /** Clocks shown until the person picks their own: the business's time zone and the West Coast. */
    public const DEFAULT_CLOCKS = ['America/New_York', 'America/Los_Angeles'];

    public const MAX_CLOCKS = 6;

    /** @return list<string> */
    public static function clocks(User $user): array
    {
        $saved = is_array($user->world_clocks) ? array_values(array_filter($user->world_clocks, fn ($zone) => is_string($zone) && in_array($zone, timezone_identifiers_list(), true))) : [];

        return $saved === [] ? self::DEFAULT_CLOCKS : array_slice($saved, 0, self::MAX_CLOCKS);
    }

    /** @return list<string> */
    public static function available(User $user): array
    {
        return array_values(array_filter(array_keys(self::WIDGETS),
            fn (string $key): bool => $key !== 'unpaid_invoices' || $user->hasPermission(Permissions::SALES_VIEW)));
    }

    /**
     * The person's order, with widgets they never placed (new ones, or newly granted) added where the default puts them,
     * and anything they may no longer have dropped.
     *
     * @return array{order: list<string>, hidden: list<string>}
     */
    public static function for(User $user): array
    {
        $available = self::available($user);
        $saved = is_array($user->dashboard_layout) ? $user->dashboard_layout : [];
        $order = array_values(array_intersect(array_map('strval', (array) ($saved['order'] ?? [])), $available));
        foreach ($available as $index => $key) {
            if (! in_array($key, $order, true)) {
                $before = array_slice($available, 0, $index);
                $at = 0;
                foreach ($order as $position => $placed) {
                    if (in_array($placed, $before, true)) {
                        $at = $position + 1;
                    }
                }
                array_splice($order, $at, 0, [$key]);
            }
        }
        $hidden = array_values(array_intersect(array_map('strval', (array) ($saved['hidden'] ?? [])), $available));

        return ['order' => $order, 'hidden' => $hidden];
    }
}
