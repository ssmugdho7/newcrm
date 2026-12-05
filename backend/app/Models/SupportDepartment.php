<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Facades\DB;

/** A support department. Its members see and work its tickets and hear about new ones. */
class SupportDepartment extends Model
{
    protected $fillable = ['name', 'email', 'hidden_from_customers', 'mail_enabled', 'imap_host', 'imap_port', 'imap_encryption', 'imap_username', 'imap_folder', 'imap_delete_after_import'];

    /** The mailbox password is encrypted with APP_KEY and never sent to the browser. */
    protected $hidden = ['imap_password'];

    public const ENCRYPTIONS = ['ssl', 'starttls', 'none'];

    protected function casts(): array
    {
        return [
            'hidden_from_customers' => 'boolean', 'mail_enabled' => 'boolean', 'imap_delete_after_import' => 'boolean',
            'imap_port' => 'integer', 'imap_password' => 'encrypted', 'mail_checked_at' => 'immutable_datetime',
        ];
    }

    public function mailConfigured(): bool
    {
        return filled($this->imap_host) && filled($this->imap_username) && filled($this->imap_password);
    }

    public function members(): BelongsToMany
    {
        return $this->belongsToMany(User::class)->orderBy('name');
    }

    public function tickets(): HasMany
    {
        return $this->hasMany(SupportTicket::class);
    }

    /** @return list<int> */
    public static function idsFor(User $user): array
    {
        return DB::table('support_department_user')->where('user_id', $user->id)->pluck('support_department_id')->map(fn ($id) => (int) $id)->all();
    }
}
