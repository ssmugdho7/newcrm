<?php

namespace App\Console\Commands;

use App\Enums\UserRole;
use App\Models\User;
use App\Support\ModuleLock;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;

/** Reads the hash from standard input, so neither it nor the code ends up in the shell's history. Locks nothing and unlocks nothing. */
#[Signature('crm:module-code {email : The administrator who may lock and unlock modules}')]
#[Description('Set the code (as a bcrypt hash on standard input) that unlocks the chatbot and voice commands')]
class SetModuleCode extends Command
{
    public function handle(): int
    {
        $owner = User::query()->where('email', (string) $this->argument('email'))->where('role', UserRole::Admin)->first();
        if ($owner === null) {
            $this->error('No administrator has that email address.');

            return self::INVALID;
        }

        return $this->store(trim((string) stream_get_contents(STDIN)), $owner);
    }

    public function store(string $hash, User $owner): int
    {
        if ((password_get_info($hash)['algoName'] ?? null) !== 'bcrypt') {
            $this->error('Give the bcrypt hash of the code on standard input.');

            return self::INVALID;
        }
        ModuleLock::setCode($hash, $owner);
        $this->info('The code is set.');

        return self::SUCCESS;
    }
}
