<?php

namespace App\Models;

use Database\Factories\CustomerAccountFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;

#[Fillable(['name'])]
class CustomerAccount extends Model
{
    /** @use HasFactory<CustomerAccountFactory> */
    use HasFactory;

    public function groups(): BelongsToMany
    {
        return $this->belongsToMany(CustomerGroup::class, 'customer_group_members')->orderBy('name');
    }

    /** Account managers: the staff responsible for this customer (legacy "customer admins"). */
    public function managers(): BelongsToMany
    {
        return $this->belongsToMany(User::class, 'customer_managers')->withPivot('assigned_at')->orderBy('name');
    }
}
