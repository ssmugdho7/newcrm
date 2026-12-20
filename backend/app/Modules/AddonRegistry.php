<?php

namespace App\Modules;

use Illuminate\Validation\Rule;

class AddonRegistry
{
    public const HOSTING = 'bluehost-mail';

    public const CONNECTION = 'bluehost-connection';

    public const CUSTOMER_SIGNUP = 'customer-signup';

    public const ONLINE_STORE = 'online-store';

    private const MODULES = [
        'quick-resources' => [
            'name' => 'Quick resources',
            'description' => 'Give staff a dedicated page for frequently used guides and tools.',
            'href' => '/admin/resources',
            'fields' => [
                'title' => ['label' => 'Page title', 'type' => 'text', 'required' => true, 'max_length' => 100, 'default' => 'Quick resources'],
                'description' => ['label' => 'Page introduction', 'type' => 'textarea', 'required' => false, 'max_length' => 600, 'default' => null],
                'link_label' => ['label' => 'First link label', 'type' => 'text', 'required' => true, 'max_length' => 100, 'default' => null],
                'link_url' => ['label' => 'First link URL', 'type' => 'url', 'required' => true, 'max_length' => 2048, 'default' => null],
                'secondary_label' => ['label' => 'Second link label', 'type' => 'text', 'required' => false, 'required_with' => 'secondary_url', 'max_length' => 100, 'default' => null],
                'secondary_url' => ['label' => 'Second link URL', 'type' => 'url', 'required' => false, 'required_with' => 'secondary_label', 'max_length' => 2048, 'default' => null],
            ],
        ],
        'workspace-notice' => [
            'name' => 'Workspace notice',
            'description' => 'Publish a notice at the top of the staff overview.',
            'href' => null,
            'fields' => [
                'title' => ['label' => 'Notice title', 'type' => 'text', 'required' => true, 'max_length' => 100, 'default' => 'Workspace notice'],
                'message' => ['label' => 'Notice message', 'type' => 'textarea', 'required' => true, 'max_length' => 600, 'default' => null],
                'tone' => [
                    'label' => 'Notice style', 'type' => 'select', 'required' => true, 'default' => 'info',
                    'options' => ['info' => 'Information', 'success' => 'Success', 'warning' => 'Attention'],
                ],
            ],
        ],
        self::CUSTOMER_SIGNUP => [
            'name' => 'Customer sign-up',
            'description' => 'Let customers create their own portal account from the customer sign-in page.',
            'href' => null,
            'fields' => [
                'intro' => ['label' => 'Note on the sign-up page (optional)', 'type' => 'textarea', 'required' => false, 'max_length' => 300, 'default' => null],
            ],
        ],
        self::ONLINE_STORE => [
            'name' => 'Online store',
            'description' => 'Let customers order services from a price list on /store and in the portal. Each order becomes an invoice they can pay online.',
            'href' => '/admin/store',
            'fields' => [
                'intro' => ['label' => 'Note at the top of the store (optional)', 'type' => 'textarea', 'required' => false, 'max_length' => 400, 'default' => null],
            ],
        ],
        self::HOSTING => [
            'name' => 'Bluehost mail tools',
            'description' => 'Manage mailboxes, forwarding and hosted domains from the CRM.',
            'href' => '/admin/hosting',
            'admin_only' => true,
            'provider' => 'cpanel',
            'requires' => [self::CONNECTION],
            'fields' => [],
        ],
        self::CONNECTION => [
            'name' => 'Bluehost cPanel connection',
            'description' => 'Provides the verified cPanel connection required by Bluehost mail tools.',
            'href' => null,
            'dependency_only' => true,
            'fields' => [],
        ],
    ];

    /** @return list<string> */
    public function installOrder(string $key, array $path = []): array
    {
        if (in_array($key, $path, true)) {
            throw new \LogicException('Add-on dependency cycle: '.$key);
        }

        $keys = [];
        foreach ($this->resolve($key)['requires'] ?? [] as $dependency) {
            $keys = [...$keys, ...$this->installOrder($dependency, [...$path, $key])];
        }

        return array_values(array_unique([...$keys, $key]));
    }

    public function all(): array
    {
        return self::MODULES;
    }

    public function resolve(string $key): array
    {
        abort_unless(isset(self::MODULES[$key]), 404);

        return self::MODULES[$key];
    }

    public function validationRules(array $module): array
    {
        $rules = ['settings' => ['required', 'array:'.implode(',', array_keys($module['fields']))]];

        foreach ($module['fields'] as $key => $field) {
            $presence = $field['required'] ? ['required'] : ['nullable'];
            if (isset($field['required_with'])) {
                $presence[] = 'required_with:settings.'.$field['required_with'];
            }

            $format = match ($field['type']) {
                'select' => [Rule::in(array_keys($field['options']))],
                'url' => ['string', 'url:https', 'max:'.$field['max_length']],
                default => ['string', 'max:'.$field['max_length']],
            };

            $rules['settings.'.$key] = [...$presence, ...$format];
        }

        return $rules;
    }

    public function values(array $module, ?array $stored): array
    {
        $values = [];
        foreach ($module['fields'] as $key => $field) {
            $values[$key] = $stored[$key] ?? $field['default'];
        }

        return $values;
    }
}
