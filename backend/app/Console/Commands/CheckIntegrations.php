<?php

namespace App\Console\Commands;

use App\Enums\UserRole;
use App\Models\CrmNotification;
use App\Models\IntegrationCredential;
use App\Models\User;
use App\Support\Integrations\Integrations;
use Illuminate\Console\Command;

/**
 * Once a day, asks each connected service whether it still accepts the CRM's keys. When one turns them down
 * (or can't be reached two days running), every active administrator gets a bell notice and an email, at most
 * once a week per service while it stays broken.
 */
class CheckIntegrations extends Command
{
    protected $signature = 'crm:check-integrations';

    protected $description = 'Check that connected outside services still accept their keys, and tell admins when one stops';

    public function handle(): int
    {
        $records = IntegrationCredential::query()->get()->keyBy('provider');
        foreach (Integrations::catalog() as $provider => $definition) {
            $present = Integrations::present($provider, $records->get($provider));
            if ($present['status'] !== 'connected' || ! $present['testable']) {
                Integrations::clearCheck($provider);

                continue;
            }
            $result = Integrations::test($provider);
            $this->line("{$definition['name']}: ".($result['ok'] ? 'working' : 'NOT working').' - '.$result['message']);
            if (Integrations::recordCheck($provider, $result)) {
                $admins = User::query()->where('role', UserRole::Admin)->whereNull('disabled_at')->pluck('id');
                CrmNotification::send($admins, null, 'integration', "{$definition['name']} stopped working",
                    $result['message'].' Open Add-ons to check its keys.', '/admin/addons');
            }
        }

        return self::SUCCESS;
    }
}
