<?php

namespace App\Console\Commands;

use App\Models\BankConnection;
use App\Support\Bank\BankSync;
use App\Support\Bank\Plaid;
use App\Support\Bank\PlaidError;
use Illuminate\Console\Command;

/** Picks up finished bank sign-ins and brings in new transactions from every connected bank. */
class SyncBankFeeds extends Command
{
    protected $signature = 'crm:sync-bank-feeds';

    protected $description = 'Bring in new transactions from the banks connected to Accounting';

    public function handle(): int
    {
        if (! Plaid::enabled()) {
            return self::SUCCESS;
        }
        try {
            BankSync::finishLinks();
        } catch (PlaidError $error) {
            $this->warn($error->getMessage());
        }
        foreach (BankConnection::query()->orderBy('id')->get() as $connection) {
            // Signing in again is up to a person; asking the bank before that only fails again.
            if ($connection->status !== 'active') {
                continue;
            }
            try {
                $result = BankSync::sync($connection, 45);
                $this->line("Connection {$connection->id}: {$result['added']} new transactions");
            } catch (PlaidError $error) {
                $this->warn("Connection {$connection->id}: ".$error->getMessage());
            }
        }

        return self::SUCCESS;
    }
}
