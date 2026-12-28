<?php

namespace App\Support\Voice;

use App\Enums\UserRole;
use App\Models\CustomerAccount;
use App\Models\Lead;
use App\Models\User;
use App\Models\Vendor;
use App\Support\Permissions;
use App\Support\Phone\PhoneNumber;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Collection;
use Illuminate\Support\Str;

/**
 * How to reach somebody: "what is Parker's phone number?". A spoken name can be a customer, somebody who works there, a lead,
 * a vendor or a colleague. One of them gives the numbers, several give the names to choose from. Nobody hears about a record they may not open.
 */
final class VoiceContacts
{
    /** The kinds, and the columns with their names. */
    public const KINDS = ['customer' => ['name'], 'contact' => ['name'], 'lead' => ['name', 'company'], 'vendor' => ['name', 'contact_name'], 'staff' => ['name']];

    /** Names to choose from, and people shown for one customer. */
    private const MANY = 5;

    private function __construct(private readonly User $user) {}

    /**
     * @param  string|null  $name  as it was heard
     * @param  int|null  $id  the record they picked, or the one that is open
     * @return array{who: list<array<string, mixed>>, count: int, rows: list<array<string, mixed>>}
     */
    public static function reach(User $user, ?string $name, string $kind = 'customer', ?int $id = null): array
    {
        $contacts = new self($user);
        $found = $id !== null ? $contacts->records($kind)->whereKey($id)->get()->toBase()->map(fn (Model $one): array => [$kind, $one]) : $contacts->called((string) $name);
        $only = $found->count() === 1 ? $found->first() : null;

        return ['who' => $contacts->choices($found), 'count' => $only ? 1 : 0, 'rows' => $only ? $contacts->ways(...$only) : []];
    }

    /** The records of that kind this person may open. */
    private function records(string $kind): Builder
    {
        $granted = fn (Builder $all, string $grant): Builder => $all->when(! $this->user->hasPermission($grant), fn (Builder $none) => $none->whereRaw('1 = 0'));

        return match ($kind) {
            'customer' => $granted(CustomerAccount::query(), Permissions::CUSTOMERS_MANAGE),
            'contact' => $granted(User::query()->where('role', UserRole::Customer)->whereNull('disabled_at')->whereNotNull('customer_account_id'), Permissions::CUSTOMERS_MANAGE)->with('customerAccount'),
            // A lead that became a customer is that customer now.
            'lead' => Lead::query()->visibleTo($this->user)->whereNull('junk_at')->whereDoesntHave('customer'),
            'vendor' => $granted(Vendor::query()->where('active', true), Permissions::PURCHASING_VIEW),
            // Administrators see everybody on the Staff page, the others who has a direct line, as in the browser phone.
            'staff' => User::query()->whereIn('role', [UserRole::Admin, UserRole::Staff])->whereNull('disabled_at')
                ->when(! $this->user->isAdmin(), fn (Builder $lines) => $granted($lines->whereNotNull('direct_number'), Permissions::PHONE_USE)),
        };
    }

    /** @return Collection<int, array{string, Model}> */
    private function called(string $name): Collection
    {
        $like = '%'.addcslashes($name, '%_\\').'%';
        $found = $this->each(fn (string $kind): Collection => $this->records($kind)->where(fn (Builder $names) => $names->whereAny(self::KINDS[$kind], 'like', $like))
            ->orderByRaw('CASE WHEN LOWER(name) = ? THEN 0 ELSE 1 END', [Str::lower($name)])->orderBy('name')->orderBy('id')->limit(self::MANY)->get()->toBase());
        if ($found->isEmpty()) {
            $found = $this->alike($name);
        }
        // The whole name counts for one, also when another begins the same. One word is hardly ever the whole name.
        $exact = str_contains($name, ' ') ? $found->filter(fn (array $one): bool => Str::lower($one[1]->name) === Str::lower($name)) : collect();
        $found = $exact->isNotEmpty() ? $exact : $found;
        // "Morgan" is the customer, also when a colleague is called Morgan. A colleague's whole name was found above.
        $others = $found->reject(fn (array $one): bool => $one[0] === 'staff');
        $found = $others->isNotEmpty() && $exact->isEmpty() ? $others : $found;
        // Who works at a customer of that name is on that customer's card.
        $customers = $found->filter(fn (array $one): bool => $one[0] === 'customer')->map(fn (array $one): int => $one[1]->id)->all();

        return $found->reject(fn (array $one): bool => $one[0] === 'contact' && in_array($one[1]->customer_account_id, $customers, true))->take(self::MANY)->values();
    }

    /** Names are often heard with other letters ("Morgen"). @return Collection<int, array{string, Model}> */
    private function alike(string $name): Collection
    {
        $scores = collect(self::KINDS)->flatMap(fn (array $names, string $kind): Collection => $this->records($kind)->toBase()->limit(5000)->get(['id', ...$names])
            ->map(fn (object $one): array => [$kind, $one->id, max(array_map(fn (string $column): float => VoiceAnswers::sounds($name, (string) $one->$column), $names))])->values())
            ->filter(fn (array $one): bool => $one[2] >= VoiceAnswers::ALIKE)->sortByDesc(2)->values();
        $close = $scores->filter(fn (array $one): bool => $one[2] >= $scores->first()[2] - 4)->take(self::MANY);

        return $this->each(fn (string $kind): Collection => $this->records($kind)->whereKey($close->where(0, $kind)->pluck(1)->all())->orderBy('name')->orderBy('id')->get()->toBase());
    }

    /** @return Collection<int, array{string, Model}> */
    private function each(callable $records): Collection
    {
        return collect(array_keys(self::KINDS))->flatMap(fn (string $kind): Collection => $records($kind)->map(fn (Model $one): array => [$kind, $one]));
    }

    /**
     * @param  Collection<int, array{string, Model}>  $found
     * @return list<array{id: int, kind: string, name: string, detail: string|null}>
     */
    private function choices(Collection $found): array
    {
        $same = $found->countBy(fn (array $one): string => $one[0].Str::lower($one[1]->name));

        return $found->map(fn (array $one): array => ['id' => $one[1]->id, 'kind' => $one[0], 'name' => $one[1]->name,
            // Where a person works, and what tells two with the same name apart.
            'detail' => match (true) {
                $one[0] === 'contact' => $one[1]->customerAccount?->name,
                $same[$one[0].Str::lower($one[1]->name)] > 1 => ($one[0] === 'staff' ? $one[1]->direct_number : $one[1]->phone) ?: null,
                default => null,
            }])->values()->all();
    }

    /** The one they asked for, and then the people there. @return list<array<string, mixed>> */
    private function ways(string $kind, Model $one): array
    {
        $row = fn (string $kind, int $id, string $title, ?string $phone, ?string $email, ?string $address = null): array => ['kind' => $kind, 'id' => $id, 'title' => $title,
            'phone' => trim((string) $phone) ?: null, 'email' => trim((string) $email) ?: null, 'address' => $address];
        $place = fn (?CustomerAccount $at): ?string => self::line($at?->service_address ?: $at?->billing_address);
        if ($kind === 'contact') {
            return [$row('customer', $one->customer_account_id, $one->name, $one->contact_phone, $one->email, $place($one->customerAccount))];
        }
        if ($kind === 'staff') {
            // Somebody's own phone (call_phone) is private and never told.
            return [$row('staff', $one->id, $one->name, $one->direct_number ? PhoneNumber::display($one->direct_number) : null, $this->user->isAdmin() ? $one->email : null)];
        }
        if ($kind !== 'customer') {
            return [$row($kind, $one->id, $one->name, $one->phone, $one->email, $kind === 'vendor' ? self::line($one->address) : self::line($one->address, $one->city, trim($one->state.' '.$one->zip)))];
        }
        $people = $this->records('contact')->where('customer_account_id', $one->id)->orderByRaw('CASE WHEN id = ? THEN 0 ELSE 1 END', [$one->primary_contact_id ?? 0])->orderBy('id')->limit(self::MANY)->get()->toBase();
        // A customer can be one person, who is then the contact, too.
        $self = $people->first(fn (User $person): bool => Str::lower($person->name) === Str::lower($one->name));
        $first = $row('customer', $one->id, $one->name, $one->phone ?: $self?->contact_phone, $self?->email, $place($one));

        return [$first, ...$people->reject(fn (User $person): bool => $person === $self && in_array(trim((string) $person->contact_phone), ['', $first['phone']], true))
            ->map(fn (User $person): array => $row('contact', $person->id, $person->name, $person->contact_phone, $person->email))->values()->all()];
    }

    /** The parts of an address in one line, as it is spoken. */
    private static function line(?string ...$parts): ?string
    {
        return collect($parts)->flatMap(fn (?string $part): array => preg_split('/<br\s*\/?>|\R/i', (string) $part) ?: [])
            ->map(fn (string $part): string => trim(Str::squish(strip_tags($part)), ' ,'))->filter()->implode(', ') ?: null;
    }
}
