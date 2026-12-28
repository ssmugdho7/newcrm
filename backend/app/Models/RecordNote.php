<?php

namespace App\Models;

use App\Enums\UserRole;
use App\Support\HasCrmTrash;
use App\Support\Permissions;
use App\Support\SafeHtml;
use Illuminate\Database\Eloquent\Attributes\Scope;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Str;

/**
 * A staff note on a customer, a lead, a project, a contract or proposal, an estimate or invoice, a support ticket or a
 * team member; a note from a source of the company's own (subject "other"); or a personal note (subject "personal",
 * subject_id = its owner), which only its owner and whoever it is assigned to see. Never shown to customers, unless
 * somebody shares its private link.
 */
class RecordNote extends Model
{
    use HasCrmTrash;

    public const SUBJECTS = ['customer', 'project', 'agreement', 'sales_document', 'ticket', 'staff', 'personal'];

    public const PRIORITIES = ['low', 'medium', 'high', 'urgent'];

    public const COLOR = '#00A651';

    /** Setting that holds the color new notes start with. */
    public const COLOR_SETTING = 'note_default_color';

    /** The type of a note that only its author and the person it is assigned to can see. */
    public const PRIVATE = 'private';

    /** The source of a note, as the lists name it, and the subject it is stored under. */
    public const SOURCES = ['customer' => 'customer', 'lead' => 'lead', 'contract' => 'agreement', 'proposal' => 'agreement', 'invoice' => 'sales_document', 'estimate' => 'sales_document',
        'credit_note' => 'sales_document', 'staff' => 'staff', 'ticket' => 'ticket', 'project' => 'project', 'personal_note' => 'personal'];

    protected $attributes = ['kind' => 'general', 'priority' => 'medium', 'is_private' => false, 'is_pinned' => false];

    protected $hidden = ['public_token'];

    protected function casts(): array
    {
        return ['is_private' => 'boolean', 'is_pinned' => 'boolean', 'edited_at' => 'datetime', 'contacted_at' => 'datetime'];
    }

    protected static function booted(): void
    {
        static::creating(fn (self $note) => $note->color ??= self::defaultColor());
    }

    public function author(): BelongsTo
    {
        return $this->belongsTo(User::class, 'user_id');
    }

    public function assignee(): BelongsTo
    {
        return $this->belongsTo(User::class, 'assigned_to');
    }

    public function files(): HasMany
    {
        return $this->hasMany(CustomerFile::class);
    }

    public static function defaultColor(): string
    {
        $color = CrmSetting::read(self::COLOR_SETTING);

        return is_string($color) && preg_match('/^#[0-9A-F]{6}$/', $color) === 1 ? $color : self::COLOR;
    }

    /** A private note exists only for the person who wrote it and the one it is assigned to, administrators included. */
    #[Scope]
    protected function readableBy(Builder $query, User $user): void
    {
        $query->where(fn (Builder $scope) => self::readable($scope, $user));
    }

    public static function readable(Builder $scope, User $user): Builder
    {
        return $scope->where('is_private', false)->orWhere('user_id', $user->id)->orWhere('assigned_to', $user->id);
    }

    /** Every note this person may read: on the records they may open, their own, and those given to them. */
    #[Scope]
    protected function visibleTo(Builder $query, User $user): void
    {
        $this->readableBy($query, $user);
        $query->where(function (Builder $any) use ($user): void {
            $any->where('record_notes.assigned_to', $user->id)->orWhere('subject_type', 'other')->orWhere(fn (Builder $own) => $own->where('subject_type', 'personal')->where('subject_id', $user->id));
            foreach (self::openTo($user) as $type => $records) {
                $any->orWhere(fn (Builder $about) => $about->where('subject_type', $type)->whereIn('subject_id', $records->select($records->getModel()->getQualifiedKeyName())));
            }
        });
    }

    /**
     * The records this person may open, by subject type: the notes on them are theirs to read, and new ones can be about them.
     *
     * @return array<string, Builder<covariant Model>>
     */
    public static function openTo(User $user): array
    {
        $may = fn (string $ability): bool => Gate::forUser($user)->allows($ability);

        return [
            'lead' => Lead::query()->visibleTo($user), 'project' => Project::query()->forStaff($user), 'ticket' => SupportTicket::query()->visibleTo($user),
            ...($may('pick-customers') ? ['customer' => CustomerAccount::query()] : []),
            ...($may(Permissions::SALES_VIEW) ? ['agreement' => Agreement::query(), 'sales_document' => SalesDocument::query()] : []),
            ...($may(Permissions::HR_MANAGE) ? ['staff' => User::query()->whereIn('role', [UserRole::Admin, UserRole::Staff])] : []),
        ];
    }

    /** Keeps the formatted text and the same words as plain text. */
    public function write(string $html): void
    {
        // Text without any tags has its lines from line breaks.
        $clean = SafeHtml::document(preg_match('/<[a-z][^>]*>/i', $html) === 1 ? $html : nl2br(e($html)));
        $this->body = SafeHtml::lines($clean);
        $this->body_html = $clean;
    }

    public function html(): string
    {
        return $this->body_html ?? '<p>'.nl2br(e($this->body), false).'</p>';
    }

    /** The title, or else the first sentence. */
    public function heading(): string
    {
        if (filled($this->title)) {
            return $this->title;
        }
        $text = Str::squish($this->body);

        return Str::limit(preg_match('/^.{3,}?[.!?](?=\s|$)/u', $text, $first) === 1 ? $first[0] : $text, 80, '…');
    }

    public function editableBy(User $user): bool
    {
        return $this->user_id === $user->id || ($user->isAdmin() && ! $this->is_private);
    }

    public function deletableBy(User $user): bool
    {
        return $this->user_id === $user->id || $user->isAdmin();
    }

    /** Name in the Trash list, which administrators read, so a private note shows no content. */
    public function getTrashTitleAttribute(): string
    {
        return $this->is_private ? 'Private note' : ($this->title ?? Str::limit(Str::squish($this->body), 80));
    }
}
