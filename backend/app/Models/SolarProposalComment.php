<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class SolarProposalComment extends Model
{
    protected $fillable = ['user_id', 'author_name', 'author_email', 'body'];

    public function proposal(): BelongsTo
    {
        return $this->belongsTo(SolarProposal::class, 'solar_proposal_id');
    }
}
