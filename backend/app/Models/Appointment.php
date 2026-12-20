<?php

namespace App\Models;

use App\Support\HasCrmTrash;
use App\Support\Permissions;
use Illuminate\Database\Eloquent\Attributes\Scope;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Appointment extends Model
{
    use HasCrmTrash;

    /** "requested" is an online booking that staff have not confirmed yet. */
    public const STATUSES = ['requested', 'scheduled', 'completed', 'cancelled'];

    protected function casts(): array
    {
        return ['starts_at' => 'datetime', 'ends_at' => 'datetime', 'client_visible' => 'boolean', 'notify_client' => 'boolean', 'booked_online' => 'boolean'];
    }

    /** A secure address of a video call, or null. */
    public static function meetingUrl(?string $value): ?string
    {
        $url = StaffLink::address($value);

        return $url !== null && strlen($url) <= 500 && stripos($url, 'https://') === 0 ? $url : null;
    }

    public function attendees(): BelongsToMany
    {
        return $this->belongsToMany(User::class, 'appointment_attendees');
    }

    /** Crew updates, newest first. */
    public function updates(): HasMany
    {
        return $this->hasMany(AppointmentUpdate::class)->latest('created_at')->latest('id');
    }

    public function customer(): BelongsTo
    {
        return $this->belongsTo(CustomerAccount::class, 'customer_account_id');
    }

    public function service(): BelongsTo
    {
        return $this->belongsTo(BookingService::class, 'booking_service_id');
    }

    public function lead(): BelongsTo
    {
        return $this->belongsTo(Lead::class);
    }

    public function project(): BelongsTo
    {
        return $this->belongsTo(Project::class);
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    /** Staff see appointments they booked or attend; the appointments grant sees all. */
    #[Scope]
    protected function visibleTo(Builder $query, User $user): void
    {
        if (! $user->isStaff()) {
            $query->whereRaw('1 = 0');

            return;
        }
        if (! $user->hasPermission(Permissions::APPOINTMENTS_MANAGE)) {
            $query->where(fn (Builder $scope) => $scope->where('created_by', $user->id)
                ->orWhereHas('attendees', fn (Builder $attendee) => $attendee->whereKey($user->id)));
        }
    }

    public function editableBy(User $user): bool
    {
        return $user->hasPermission(Permissions::APPOINTMENTS_MANAGE)
            || $this->created_by === $user->id
            || $this->attendees->contains('id', $user->id);
    }
}
