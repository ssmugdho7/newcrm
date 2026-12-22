<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\CallLog;
use App\Models\PhoneOptOut;
use App\Models\TextMessage;
use App\Models\User;
use App\Support\Integrations\Integrations;
use App\Support\Permissions;
use App\Support\Phone\PhoneNumber;
use App\Support\Phone\PhoneSettings;
use App\Support\Phone\Texts;
use App\Support\Phone\Twilio;
use App\Support\Phrases;
use App\Support\RecordSubject;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use RuntimeException;
use Symfony\Component\HttpFoundation\Response;
use Twilio\Jwt\AccessToken;
use Twilio\Jwt\Grants\VoiceGrant;

/**
 * Calling and texting customers through the business number (legacy core Twilio SMS and the
 * Smart Choice Call Center add-on). The inbox and call list need the phone.use grant; the texts
 * and calls on a lead or customer show to anyone who can open that record.
 */
class PhoneController extends Controller
{
    private const PAGE = 30;

    public function browserToken(Request $request): JsonResponse
    {
        $this->authorizeUse($request);
        abort_unless(Twilio::browserEnabled(), 409, 'Browser calling is not configured yet.');
        $token = new AccessToken(
            Integrations::value('services.twilio.account_sid'),
            config('services.twilio.api_key_sid'), config('services.twilio.api_key_secret'),
            3600, Twilio::identity($request->user()->id)
        );
        $grant = new VoiceGrant;
        $grant->setOutgoingApplicationSid(config('services.twilio.application_sid'));
        $grant->setIncomingAllow(true);
        $token->addGrant($grant);

        return response()->json(['data' => ['token' => $token->toJWT()]], 200, ['Cache-Control' => 'no-store, private']);
    }

    public function overview(Request $request): JsonResponse
    {
        $user = $request->user();
        abort_unless($user->isStaff(), 403);
        $canUse = $user->hasPermission(Permissions::PHONE_USE);

        return response()->json(['data' => [
            'enabled' => Twilio::enabled(),
            'number' => Twilio::enabled() ? PhoneNumber::display(Twilio::from()) : null,
            'can_use' => $canUse,
            'call_phone' => $user->call_phone,
            'browser_enabled' => Twilio::browserEnabled(),
            'unread' => $canUse ? TextMessage::query()->where('direction', 'inbound')->whereNull('read_at')->count() : 0,
            'dispositions' => PhoneSettings::read()['dispositions'],
        ]]);
    }

    /** Colleagues with a direct line, to call from the browser phone. Personal numbers (call_phone) are never listed. */
    public function staff(Request $request): JsonResponse
    {
        $this->authorizeUse($request);
        $people = User::query()->whereIn('role', ['admin', 'staff'])->whereNull('disabled_at')->whereNotNull('direct_number')
            ->whereKeyNot($request->user()->id)->orderBy('name')->get(['id', 'name', 'direct_number']);

        return response()->json(['data' => $people
            ->map(fn (User $person): array => ['id' => $person->id, 'name' => $person->name, 'phone' => PhoneNumber::normalize($person->direct_number)])
            // The business number rings the whole group, so it is nobody's own line even if it was saved as one.
            ->filter(fn (array $person): bool => $person['phone'] !== null && $person['phone'] !== Twilio::from())
            ->map(fn (array $person): array => [...$person, 'display' => PhoneNumber::display($person['phone'])])
            ->values()]);
    }

    /** Conversations, newest first: one row per number, with its last text and unread count. */
    public function conversations(Request $request): JsonResponse
    {
        $this->authorizeUse($request);
        $input = $request->validate(['page' => ['sometimes', 'integer', 'min:1', 'max:100000'], 'unread' => ['sometimes', 'boolean']]);
        $latest = TextMessage::query()->select('phone', DB::raw('MAX(id) as last_id'), DB::raw("SUM(CASE WHEN direction = 'inbound' AND read_at IS NULL THEN 1 ELSE 0 END) as unread"))
            ->groupBy('phone');
        if ($request->boolean('unread')) {
            $latest->havingRaw("SUM(CASE WHEN direction = 'inbound' AND read_at IS NULL THEN 1 ELSE 0 END) > 0");
        }
        $page = DB::query()->fromSub($latest, 'conversations')->orderByDesc('last_id')->paginate(self::PAGE, ['*'], 'page', (int) ($input['page'] ?? 1));
        $texts = TextMessage::query()->whereKey(collect($page->items())->pluck('last_id'))->get()->keyBy('id');
        $labels = RecordSubject::labels($texts->values()->filter(fn (TextMessage $text) => $text->subject_type !== null));

        return response()->json([
            'data' => collect($page->items())->map(function ($row) use ($texts, $labels): array {
                $text = $texts[$row->last_id];

                return [
                    'phone' => $row->phone,
                    'display' => PhoneNumber::display($row->phone),
                    'unread' => (int) $row->unread,
                    'subject' => $this->subject($text, $labels),
                    'last' => $this->presentText($text),
                ];
            })->values(),
            'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total()],
        ]);
    }

    /** One conversation by number (inbox) or every text on a lead or customer (record page). */
    public function texts(Request $request): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);
        $input = $request->validate([
            'phone' => ['required_without:subject_type', 'string', 'max:30'],
            'subject_type' => ['required_without:phone', Rule::in(['lead', 'customer'])],
            'subject_id' => ['required_with:subject_type', 'integer'],
        ]);
        $query = TextMessage::query()->with('user:id,name');
        if (isset($input['subject_type'])) {
            RecordSubject::resolve($request->user(), $input['subject_type'], (int) $input['subject_id']);
            $query->where('subject_type', $input['subject_type'])->where('subject_id', $input['subject_id']);
            $phone = null;
        } else {
            $this->authorizeUse($request);
            $phone = PhoneNumber::normalize($input['phone']) ?? abort(404);
            $query->where('phone', $phone);
        }
        $rows = $query->latest('id')->limit(200)->get()->reverse()->values();
        $labels = RecordSubject::labels($rows->filter(fn (TextMessage $text) => $text->subject_type !== null));
        $owner = $phone === null ? null : ($rows->last()?->subject_type ? $this->subject($rows->last(), $labels) : $this->ownerOf($phone));

        return response()->json([
            'data' => $rows->map(fn (TextMessage $text): array => $this->presentText($text))->all(),
            'meta' => [
                'phone' => $phone,
                'display' => $phone === null ? null : PhoneNumber::display($phone),
                'subject' => $owner,
                'opted_out' => $phone !== null && PhoneOptOut::blocks($phone),
                'can_send' => Twilio::enabled() && $request->user()->hasPermission(Permissions::PHONE_USE),
            ],
        ]);
    }

    public function send(Request $request): JsonResponse
    {
        $this->authorizeUse($request);
        abort_unless(Twilio::enabled(), 409, 'Texting is off until the Twilio account is set up.');
        $input = $request->validate([
            'phone' => ['required', 'string', 'max:30'],
            'body' => ['required', 'string', 'max:'.Texts::MAX_LENGTH],
            'subject_type' => ['nullable', Rule::in(['lead', 'customer'])],
            'subject_id' => ['required_with:subject_type', 'nullable', 'integer'],
        ]);
        $phone = PhoneNumber::normalize($input['phone']);
        if ($phone === null) {
            throw ValidationException::withMessages(['phone' => 'Enter a 10-digit US number or an international number starting with +.']);
        }
        $subject = null;
        if (! empty($input['subject_type'])) {
            $resolved = RecordSubject::resolve($request->user(), $input['subject_type'], (int) $input['subject_id']);
            $subject = ['type' => $resolved->type, 'id' => (int) $resolved->record->getKey()];
        }
        $text = Texts::send($phone, trim($input['body']), $subject ?? PhoneNumber::owner($phone), $request->user());

        return response()->json(['data' => $this->presentText($text->load('user:id,name'))], 201);
    }

    public function markRead(Request $request): JsonResponse
    {
        $this->authorizeUse($request);
        $phone = PhoneNumber::normalize((string) $request->validate(['phone' => ['required', 'string', 'max:30']])['phone']) ?? abort(404);
        $count = TextMessage::query()->where('phone', $phone)->where('direction', 'inbound')->whereNull('read_at')->update(['read_at' => now()]);

        return response()->json(['data' => ['marked' => $count]]);
    }

    /** Recent calls placed or received through the business number. */
    public function calls(Request $request): JsonResponse
    {
        $this->authorizeUse($request);
        $input = $request->validate(['page' => ['sometimes', 'integer', 'min:1', 'max:100000'], 'direction' => ['sometimes', Rule::in(CallLog::DIRECTIONS)]]);
        // Only calls that went through the business number (live or imported), not hand-written call notes.
        $query = CallLog::query()->where(fn ($calls) => $calls->whereNotNull('provider_sid')->orWhereNotNull('recording_path'))->with('user:id,name');
        if (isset($input['direction'])) {
            $query->where('direction', $input['direction']);
        }
        $page = $query->latest('called_at')->latest('id')->paginate(self::PAGE, ['*'], 'page', (int) ($input['page'] ?? 1));
        $labels = RecordSubject::labels(collect($page->items())->filter(fn (CallLog $call) => $call->subject_type !== null));

        return response()->json([
            'data' => collect($page->items())->map(fn (CallLog $call): array => $this->presentCall($call, $labels))->values(),
            'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total()],
        ]);
    }

    /** Rings the staff member's own phone, then connects the customer from the business number. */
    public function call(Request $request): JsonResponse
    {
        $this->authorizeUse($request);
        abort_unless(Twilio::enabled(), 409, 'Calling is off until the Twilio account is set up.');
        $user = $request->user();
        $input = $request->validate([
            'phone' => ['required', 'string', 'max:30'],
            'browser' => ['sometimes', 'boolean'],
            'subject_type' => ['nullable', Rule::in(['lead', 'customer'])],
            'subject_id' => ['required_with:subject_type', 'nullable', 'integer'],
        ]);
        $own = PhoneNumber::normalize($user->call_phone);
        if ($request->boolean('browser')) {
            abort_unless(Twilio::browserEnabled(), 409);
        } elseif ($own === null) {
            throw ValidationException::withMessages(['call_phone' => 'Add your own phone number on the Phone page first. The CRM rings it, then connects the customer.']);
        }
        $phone = PhoneNumber::normalize($input['phone']);
        if ($phone === null) {
            throw ValidationException::withMessages(['phone' => 'Enter a 10-digit US number or an international number starting with +.']);
        }
        $subject = PhoneNumber::owner($phone);
        if (! empty($input['subject_type'])) {
            $resolved = RecordSubject::resolve($user, $input['subject_type'], (int) $input['subject_id']);
            $subject = ['type' => $resolved->type, 'id' => (int) $resolved->record->getKey()];
        }
        $call = new CallLog;
        $call->forceFill([
            'subject_type' => $subject['type'] ?? null,
            'subject_id' => $subject['id'] ?? null,
            'user_id' => $user->id,
            'direction' => 'outbound',
            'outcome' => 'no_answer',
            'phone' => $phone,
            'called_at' => now(),
            'status' => 'queued',
        ])->save();
        if ($request->boolean('browser')) {
            return response()->json(['data' => ['id' => $call->id]], 201);
        }
        try {
            $started = Twilio::startCall($own, Twilio::webhookUrl('voice/connect', ['call' => $call->id]), Twilio::webhookUrl('voice/status', ['call' => $call->id]));
            $call->forceFill(['provider_sid' => $started['sid'] ?: null, 'status' => $started['status']])->save();
        } catch (RuntimeException $error) {
            $call->forceFill(['status' => 'failed', 'notes' => $error->getMessage()])->save();
            throw ValidationException::withMessages(['phone' => $error->getMessage()]);
        }

        return response()->json(['data' => $this->presentCall($call->load('user:id,name'), [])], 201);
    }

    /** Staff pick a call result and add notes after the call. */
    public function updateCall(Request $request, int $call): JsonResponse
    {
        $user = $request->user();
        abort_unless($user->isStaff(), 403);
        $record = CallLog::findOrFail($call);
        $this->authorizeCall($user, $record);
        $input = $request->validate([
            'disposition' => ['nullable', 'string', Rule::in(PhoneSettings::read()['dispositions'])],
            'notes' => ['nullable', 'string', 'max:5000'],
        ]);
        $record->forceFill([
            'disposition' => $input['disposition'] ?? null,
            'notes' => isset($input['notes']) ? trim($input['notes']) ?: null : null,
        ])->save();

        return response()->json(['data' => $this->presentCall($record->load('user:id,name'), RecordSubject::labels(collect([$record])->filter(fn ($row) => $row->subject_type !== null)))]);
    }

    public function recording(Request $request, int $call): Response
    {
        $user = $request->user();
        abort_unless($user->isStaff(), 403);
        $record = CallLog::findOrFail($call);
        $this->authorizeCall($user, $record);
        if ($record->recording_path) {
            abort_unless(Storage::disk('local')->exists($record->recording_path), 404);

            return response(Storage::disk('local')->get($record->recording_path), 200, [
                'Content-Type' => 'audio/mpeg', 'Content-Disposition' => "inline; filename=\"call-{$record->id}.mp3\"", 'Cache-Control' => 'private, no-store',
            ]);
        }
        abort_unless($record->recording_sid && Twilio::enabled(), 404);

        return response(Twilio::recording($record->recording_sid), 200, [
            'Content-Type' => 'audio/mpeg', 'Content-Disposition' => "inline; filename=\"call-{$record->id}.mp3\"", 'Cache-Control' => 'private, no-store',
        ]);
    }

    /** The staff member's own phone, which rings first when they place a call. */
    public function myPhone(Request $request): JsonResponse
    {
        $user = $request->user();
        abort_unless($user->isStaff(), 403);
        $raw = $request->validate(['call_phone' => ['nullable', 'string', 'max:30']])['call_phone'] ?? null;
        $phone = $raw === null || trim($raw) === '' ? null : PhoneNumber::normalize($raw);
        if ($raw !== null && trim($raw) !== '' && $phone === null) {
            throw ValidationException::withMessages(['call_phone' => 'Enter a 10-digit US number or an international number starting with +.']);
        }
        $user->forceFill(['call_phone' => $phone])->save();

        return response()->json(['data' => ['call_phone' => $phone]]);
    }

    public function settings(Request $request): JsonResponse
    {
        abort_unless($request->user()->isAdmin(), 403);

        return response()->json(['data' => $this->presentSettings()]);
    }

    public function updateSettings(Request $request): JsonResponse
    {
        abort_unless($request->user()->isAdmin(), 403);
        $triggers = array_keys(PhoneSettings::triggers());
        $input = $request->validate([
            'ring_user_ids' => ['present', 'array', 'max:10'],
            'ring_user_ids.*' => ['integer', 'distinct', Rule::exists('users', 'id')->whereIn('role', ['admin', 'staff'])->whereNull('disabled_at')],
            'greeting' => ['nullable', 'string', 'max:500'],
            'ring_seconds' => ['required', 'integer', 'min:10', 'max:60'],
            'voicemail' => ['required', 'boolean'],
            'voicemail_prompt' => ['nullable', 'string', 'max:500'],
            'record_calls' => ['required', 'boolean'],
            'dispositions' => ['required', 'array', 'min:1', 'max:40'],
            'dispositions.*' => ['required', 'string', 'max:80', 'distinct'],
            'texts' => ['required', 'array:'.implode(',', $triggers)],
            'texts.*.enabled' => ['required', 'boolean'],
            'texts.*.body' => ['required', 'string', 'max:640'],
            'direct_numbers' => ['sometimes', 'array', 'max:200'],
            'direct_numbers.*' => ['nullable', 'string', 'max:30'],
        ]);
        $direct = $this->directNumbers($input['direct_numbers'] ?? []);
        $settings = PhoneSettings::read();
        foreach (['ring_user_ids', 'ring_seconds', 'voicemail', 'record_calls'] as $key) {
            $settings[$key] = $input[$key];
        }
        $settings['ring_user_ids'] = array_map('intval', $input['ring_user_ids']);
        $settings['greeting'] = trim((string) ($input['greeting'] ?? ''));
        $settings['voicemail_prompt'] = trim((string) ($input['voicemail_prompt'] ?? '')) ?: PhoneSettings::defaults()['voicemail_prompt'];
        $settings['dispositions'] = array_values(array_map('trim', $input['dispositions']));
        foreach ($input['texts'] as $key => $text) {
            $settings['texts'][$key] = ['enabled' => (bool) $text['enabled'], 'body' => trim($text['body'])];
        }
        PhoneSettings::write($settings, $request->user());
        DB::transaction(function () use ($direct): void {
            // Clear first, so two people can swap numbers in one save.
            User::query()->whereKey(array_keys($direct))->update(['direct_number' => null]);
            foreach ($direct as $id => $number) {
                if ($number !== null) {
                    User::query()->whereKey($id)->update(['direct_number' => $number]);
                }
            }
        });

        return response()->json(['data' => $this->presentSettings()]);
    }

    /**
     * Staff id => E.164 direct line (or null to clear), checked for format, staff and clashes.
     *
     * @return array<int, string|null>
     */
    private function directNumbers(array $input): array
    {
        $staff = User::query()->whereIn('role', ['admin', 'staff'])->whereNull('disabled_at')->whereKey(array_keys($input))->pluck('id')->all();
        $numbers = [];
        foreach ($input as $id => $raw) {
            if (! in_array((int) $id, $staff, true)) {
                throw ValidationException::withMessages(["direct_numbers.{$id}" => 'Choose an active staff member.']);
            }
            $number = filled($raw) ? PhoneNumber::normalize((string) $raw) : null;
            if (filled($raw) && $number === null) {
                throw ValidationException::withMessages(["direct_numbers.{$id}" => 'Enter a phone number such as (555) 123-4567.']);
            }
            if ($number !== null && ($number === Twilio::from() || in_array($number, $numbers, true))) {
                throw ValidationException::withMessages(["direct_numbers.{$id}" => 'Each direct line needs its own number, different from the business number.']);
            }
            $numbers[(int) $id] = $number;
        }
        $taken = User::query()->whereIn('direct_number', array_filter($numbers))->whereKeyNot(array_keys($numbers))->value('name');
        if ($taken !== null) {
            throw ValidationException::withMessages(['direct_numbers' => "One of those numbers is already {$taken}'s direct line."]);
        }

        return $numbers;
    }

    /** @return array<string, mixed> */
    private function presentSettings(): array
    {
        $settings = PhoneSettings::read();
        $ring = User::query()->whereKey($settings['ring_user_ids'])->get(['id', 'name', 'call_phone']);

        return [
            ...$settings,
            'enabled' => Twilio::enabled(),
            'number' => Twilio::enabled() ? PhoneNumber::display(Twilio::from()) : null,
            'webhooks' => ['sms' => Twilio::webhookUrl('sms'), 'voice' => Twilio::webhookUrl('voice/incoming')],
            'ring_people' => $ring->map(fn (User $person): array => ['id' => $person->id, 'name' => $person->name, 'has_phone' => $person->call_phone !== null])->values(),
            'triggers' => collect(PhoneSettings::triggers())->map(fn (array $trigger, string $key): array => ['key' => $key, ...$trigger])->values(),
            'staff' => User::query()->whereIn('role', ['admin', 'staff'])->whereNull('disabled_at')->orderBy('name')->get(['id', 'name', 'call_phone', 'direct_number'])
                ->map(fn (User $person): array => ['id' => $person->id, 'name' => $person->name, 'has_phone' => $person->call_phone !== null,
                    'direct_number' => $person->direct_number ? PhoneNumber::display($person->direct_number) : null])->values(),
        ];
    }

    private function authorizeUse(Request $request): void
    {
        abort_unless($request->user()->isStaff(), 403);
        abort_unless($request->user()->hasPermission(Permissions::PHONE_USE), 403);
    }

    /** Phone users see every call; others only calls on records they can open, or their own. */
    private function authorizeCall(User $user, CallLog $call): void
    {
        if ($user->hasPermission(Permissions::PHONE_USE) || $call->user_id === $user->id) {
            return;
        }
        abort_if($call->subject_type === null, 404);
        RecordSubject::resolve($user, $call->subject_type, (int) $call->subject_id);
    }

    /** @return array{type: string, id: int, name: string, url: string}|null */
    private function subject(TextMessage|CallLog $row, array $labels): ?array
    {
        if ($row->subject_type === null) {
            return null;
        }
        $key = "{$row->subject_type}:{$row->subject_id}";

        return ['type' => $row->subject_type, 'id' => (int) $row->subject_id, 'name' => $labels[$key] ?? 'Deleted record', 'url' => RecordSubject::urlFor($row->subject_type, (int) $row->subject_id)];
    }

    private function ownerOf(string $phone): ?array
    {
        $owner = PhoneNumber::owner($phone);
        if ($owner === null) {
            return null;
        }
        $labels = RecordSubject::labels(collect([(object) ['subject_type' => $owner['type'], 'subject_id' => $owner['id']]]));

        return ['type' => $owner['type'], 'id' => $owner['id'], 'name' => $labels["{$owner['type']}:{$owner['id']}"] ?? '', 'url' => RecordSubject::urlFor($owner['type'], $owner['id'])];
    }

    /** @return array<string, mixed> */
    private function presentText(TextMessage $text): array
    {
        return [
            'id' => $text->id,
            'direction' => $text->direction,
            'phone' => $text->phone,
            'body' => $text->body,
            'status' => $text->status,
            'error' => Phrases::error($text->error),
            'trigger' => $text->trigger,
            'by' => $text->user ? ['id' => $text->user->id, 'name' => $text->user->name] : null,
            'read' => $text->read_at !== null,
            'created_at' => $text->created_at?->toISOString(),
        ];
    }

    /** @return array<string, mixed> */
    private function presentCall(CallLog $call, array $labels): array
    {
        return [
            'id' => $call->id,
            'direction' => $call->direction,
            'outcome' => $call->outcome,
            'status' => $call->status,
            'phone' => $call->phone,
            'display' => $call->phone ? PhoneNumber::display($call->phone) : null,
            'disposition' => $call->disposition,
            'notes' => $call->notes,
            'duration_seconds' => $call->duration_seconds,
            'has_recording' => $call->recording_sid !== null || $call->recording_path !== null,
            'recording_seconds' => $call->recording_seconds,
            'called_at' => $call->called_at->toISOString(),
            'by' => $call->user ? ['id' => $call->user->id, 'name' => $call->user->name] : null,
            'subject' => $this->subject($call, $labels),
        ];
    }
}
