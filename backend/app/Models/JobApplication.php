<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** Someone who applied for a job. Only staff with the team and payroll grant see applications. */
class JobApplication extends Model
{
    public const STATUSES = ['new' => 'New', 'reviewing' => 'Reviewing', 'interview' => 'Interview', 'hired' => 'Hired', 'declined' => 'Not a fit'];

    public const POSITIONS = ['General Construction Worker', 'Framer / Carpenter', 'Roofer', 'Painter', 'Plumber', 'Electrician',
        'Stucco Finisher', 'Project Helper / Laborer', 'Canvasser / Lead Generator', 'Sales Representative', 'Project Manager', 'Office and Administration', 'Other'];

    public const EMPLOYMENT = ['Full time', 'Part time', 'Contract', 'Seasonal'];

    public const EDUCATION = ['Some high school', 'High school diploma or GED', 'Trade school or certificate', 'Some college', 'College degree'];

    /** The yes-or-no questions on the form, by key. */
    public const QUESTIONS = [
        'legally_authorized' => 'Are you legally allowed to work in the United States?',
        'driver_license' => 'Do you have a valid driver\'s license?',
        'reliable_transport' => 'Do you have reliable transportation to job sites?',
        'heights' => 'Can you work on ladders and roofs?',
        'lift_50' => 'Can you lift 50 pounds?',
        'overtime' => 'Can you work overtime or weekends when needed?',
    ];

    protected $guarded = ['id'];

    protected function casts(): array
    {
        return ['skills' => 'array', 'answers' => 'array', 'assessments' => 'array', 'available_on' => 'date', 'signed_at' => 'datetime', 'rating' => 'integer'];
    }

    public function files(): HasMany
    {
        return $this->hasMany(JobApplicationFile::class)->orderBy('id');
    }

    public function reviewer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'reviewed_by');
    }

    public function name(): string
    {
        return trim($this->first_name.' '.$this->last_name);
    }
}
