<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Reusable subcontract wording with {placeholders} filled in when a contract is written from it. */
class VendorContractTemplate extends Model
{
    public const PLACEHOLDERS = ['{company_name}', '{vendor_name}', '{vendor_contact}', '{vendor_trade}', '{project_name}', '{contract_value}', '{start_date}', '{end_date}', '{today}'];
}
