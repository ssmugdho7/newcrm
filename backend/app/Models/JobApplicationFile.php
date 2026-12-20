<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Model;

#[Hidden(['blob_id'])]
class JobApplicationFile extends Model
{
    protected $fillable = ['job_application_id', 'kind', 'name', 'blob_id', 'size'];

    public function storagePath(): string
    {
        return 'job-applications/'.$this->blob_id;
    }
}
