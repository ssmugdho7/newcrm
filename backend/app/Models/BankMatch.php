<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** The part of a journal entry (its net amount on one account) that a bank transaction accounts for. */
class BankMatch extends Model
{
    public $timestamps = false;

    protected $guarded = ['id'];

    protected function casts(): array
    {
        return ['amount_cents' => 'integer', 'source_id' => 'integer', 'ledger_account_id' => 'integer'];
    }
}
