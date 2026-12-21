<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\CallLog;
use App\Models\CrmNotification;
use App\Models\PhoneOptOut;
use App\Models\TextMessage;
use App\Models\User;
use App\Support\Permissions;
use App\Support\Phone\PhoneNumber;
use App\Support\Phone\PhoneSettings;
use App\Support\Phone\Twilio;
use App\Support\RecordSubject;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * What Twilio calls: incoming texts and their delivery status, incoming calls (greeting, ring the
 * chosen staff phones together, then voicemail), and the two legs of a call placed from the CRM.
 * Every request must carry a valid X-Twilio-Signature for the configured webhook URL.
 */
class TwilioWebhookController extends Controller
{
    /** Twilio's opt-out and opt-in keywords. Twilio itself also stops delivery after STOP. */
    private const STOP = ['STOP', 'STOPALL', 'UNSUBSCRIBE', 'CANCEL', 'END', 'QUIT'];

    private const START = ['START', 'YES', 'UNSTOP'];

    public function sms(Request $request): Response
    {
        $this->verify($request, 'sms');
        $sid = (string) $request->input('MessageSid', '');
        $phone = PhoneNumber::normalize((string) $request->input('From', ''));
        if ($phone === null || $sid === '' || TextMessage::query()->where('provider_sid', $sid)->exists()) {
            return $this->twiml('');
        }
        $body = mb_substr(trim((string) $request->input('Body', '')), 0, 1600);
        $media = (int) $request->input('NumMedia', 0);
        if ($media > 0) {
            $body = trim($body."\n[".($media === 1 ? '1 picture or file' : "{$media} pictures or files").' sent. Open the conversation in Twilio to see it.]');
        }
        $word = strtoupper(trim($body));
        if (in_array($word, self::STOP, true)) {
            PhoneOptOut::query()->firstOrCreate(['phone' => $phone], ['opted_out_at' => now()]);
        } elseif (in_array($word, self::START, true)) {
            PhoneOptOut::query()->where('phone', $phone)->delete();
        }
        $owner = TextMessage::query()->where('phone', $phone)->whereNotNull('subject_type')->latest('id')->first(['subject_type', 'subject_id']);
        $subject = $owner ? ['type' => $owner->subject_type, 'id' => (int) $owner->subject_id] : PhoneNumber::owner($phone);
        $text = new TextMessage;
        $text->forceFill([
            'subject_type' => $subject['type'] ?? null,
            'subject_id' => $subject['id'] ?? null,
            'direction' => 'inbound',
            'phone' => $phone,
            'body' => $body === '' ? '(empty text)' : $body,
            'status' => 'received',
            'provider_sid' => $sid,
        ])->save();
        $name = $subject ? (RecordSubject::labels(collect([(object) ['subject_type' => $subject['type'], 'subject_id' => $subject['id']]]))["{$subject['type']}:{$subject['id']}"] ?? null) : null;
        CrmNotification::send($this->phoneUsers(), null, 'text', 'New text from '.($name ?: PhoneNumber::display($phone)), Str::limit($text->body, 200), '/admin/phone?phone='.rawurlencode($phone));

        return $this->twiml('');
    }

    public function smsStatus(Request $request): Response
    {
        $this->verify($request, 'sms/status');
        $status = (string) $request->input('MessageStatus', '');
        if (in_array($status, ['queued', 'sending', 'sent', 'delivered', 'undelivered', 'failed'], true)) {
            $error = $request->input('ErrorCode');
            TextMessage::query()->where('provider_sid', (string) $request->input('MessageSid', ''))->where('direction', 'outbound')
                ->update(['status' => $status, 'error' => in_array($status, TextMessage::FAILED, true) ? 'Not delivered'.($error ? " (Twilio error {$error})" : '').'.' : null]);
        }

        return response()->noContent();
    }

    /** Twilio's signed request for an authenticated browser's previously authorized call. */
    public function browser(Request $request): Response
    {
        $this->verify($request, 'voice/browser');
        abort_unless(Twilio::browserEnabled(), 409);
        $input = $request->validate(['Call' => ['required', 'integer'], 'CallSid' => ['required', 'regex:/^CA[0-9a-f]{32}$/i'], 'From' => ['required', 'string']]);
        $call = DB::transaction(function () use ($input) {
            $call = CallLog::query()->lockForUpdate()->findOrFail($input['Call']);
            $user = User::query()->whereNull('disabled_at')->find($call->user_id);
            abort_unless($user && $user->isStaff() && $user->hasPermission(Permissions::PHONE_USE)
                && $input['From'] === 'client:'.Twilio::identity($user->id)
                && $call->direction === 'outbound' && $call->called_at->gt(now()->subMinutes(5))
                && in_array($call->status, ['queued', 'ringing'], true)
                && ($call->provider_sid === null || $call->provider_sid === $input['CallSid']), 403);
            $call->forceFill(['provider_sid' => $input['CallSid'], 'status' => 'ringing'])->save();

            return $call;
        });
        $settings = PhoneSettings::read();
        $record = $settings['record_calls'] ? ' record="record-from-answer-dual" recordingStatusCallback="'.$this->attr(Twilio::webhookUrl('voice/recording', ['call' => $call->id])).'"' : '';

        return $this->twiml('<Dial callerId="'.$this->attr(Twilio::from()).'" timeout="30" action="'.$this->attr(Twilio::webhookUrl('voice/dialed', ['call' => $call->id])).'"'.$record.'><Number>'.$this->attr($call->phone).'</Number></Dial>');
    }

    public function browserAnswer(Request $request): Response
    {
        $this->verify($request, 'voice/browser-answer');
        $call = $this->callFrom($request);
        $user = User::query()->whereNull('disabled_at')->find((int) $request->query('user'));
        abort_unless($call && $user && $user->hasPermission(Permissions::PHONE_USE)
            && $request->input('ParentCallSid') === $call->provider_sid
            && $request->input('To') === 'client:'.Twilio::identity($user->id), 403);
        if ($request->input('CallStatus') === 'in-progress') {
            $call->forceFill(['user_id' => $user->id, 'outcome' => 'answered', 'status' => 'in-progress'])->save();
        }

        return response()->noContent();
    }

    /** Log, greet, ring the selected browsers, then fall through to voicemail. */
    public function incoming(Request $request): Response
    {
        $this->verify($request, 'voice/incoming');
        $settings = PhoneSettings::read();
        $phone = PhoneNumber::normalize((string) $request->input('From', ''));
        $sid = (string) $request->input('CallSid', '');
        $call = CallLog::query()->where('provider_sid', $sid)->first();
        if (! $call) {
            $owner = $phone ? PhoneNumber::owner($phone) : null;
            $call = new CallLog;
            $call->forceFill([
                'subject_type' => $owner['type'] ?? null,
                'subject_id' => $owner['id'] ?? null,
                'direction' => 'inbound',
                'outcome' => 'no_answer',
                'phone' => $phone,
                'called_at' => now(),
                'provider_sid' => $sid !== '' ? $sid : null,
                'status' => 'ringing',
            ])->save();
        }
        // A staff member's direct line rings only them, without the business greeting.
        $dialled = PhoneNumber::normalize((string) $request->input('To', ''));
        $direct = $dialled && $dialled !== Twilio::from() ? User::query()->where('direct_number', $dialled)->whereIn('role', ['admin', 'staff'])->whereNull('disabled_at')->first() : null;
        if ($direct !== null && $call->user_id === null) {
            $call->forceFill(['user_id' => $direct->id])->save();
        }
        $ring = $direct !== null ? [$direct->id] : $settings['ring_user_ids'];
        $numbers = User::query()->whereKey($ring)->whereIn('role', ['admin', 'staff'])->whereNull('disabled_at')
            ->get()->filter(fn (User $person) => ! Twilio::browserEnabled() || $person->hasPermission(Permissions::PHONE_USE));
        $numbers = Twilio::browserEnabled()
            ? $numbers->map(fn (User $person) => Twilio::identity($person->id))->take(10)
            : $numbers->pluck('call_phone')->map(fn ($number) => PhoneNumber::normalize($number))->filter()->unique()->take(10);
        $xml = $direct === null && $settings['greeting'] !== '' ? $this->say($settings['greeting']) : '';
        if ($numbers->isEmpty()) {
            return $this->twiml($xml.$this->voicemail($call, $settings));
        }
        $record = $settings['record_calls'] ? ' record="record-from-answer-dual" recordingStatusCallback="'.$this->attr(Twilio::webhookUrl('voice/recording', ['call' => $call->id])).'"' : '';
        $dial = '<Dial timeout="'.(int) $settings['ring_seconds'].'" answerOnBridge="true" action="'.$this->attr(Twilio::webhookUrl('voice/after', ['call' => $call->id])).'"'.$record.'>'
            .(Twilio::browserEnabled()
                ? $numbers->map(fn (string $identity): string => '<Client statusCallback="'.$this->attr(Twilio::webhookUrl('voice/browser-answer', ['call' => $call->id, 'user' => (int) str_replace('newcrm_staff_', '', $identity)])).'" statusCallbackEvent="answered" statusCallbackMethod="POST"><Identity>'.$this->attr($identity).'</Identity></Client>')->implode('')
                : $numbers->map(fn (string $number): string => '<Number>'.$this->attr($number).'</Number>')->implode('')).'</Dial>';

        return $this->twiml($xml.$dial);
    }

    /** After the staff phones rang: done if someone answered, otherwise voicemail. */
    public function after(Request $request): Response
    {
        $this->verify($request, 'voice/after');
        $call = $this->callFrom($request);
        $status = (string) $request->input('DialCallStatus', '');
        if ($status === 'completed' || $status === 'answered') {
            $call?->forceFill(['outcome' => 'answered', 'status' => 'completed', 'duration_seconds' => (int) $request->input('DialCallDuration', 0) ?: null,
                'duration_minutes' => $this->minutes($request->input('DialCallDuration'))])->save();

            return $this->twiml('<Hangup/>');
        }
        $call?->forceFill(['outcome' => $status === 'busy' ? 'busy' : 'no_answer'])->save();

        return $this->twiml($call ? $this->voicemail($call, PhoneSettings::read()) : '<Hangup/>');
    }

    /** A recording is ready: a voicemail, or a recorded call. */
    public function recording(Request $request): Response
    {
        $this->verify($request, 'voice/recording');
        $call = $this->callFrom($request);
        $sid = (string) $request->input('RecordingSid', '');
        if ($call && preg_match('/\ARE[0-9a-f]{32}\z/', $sid) === 1 && $request->input('RecordingStatus', 'completed') === 'completed') {
            $voicemail = $request->query('voicemail') === '1';
            $call->forceFill([
                'recording_sid' => $sid,
                'recording_seconds' => (int) $request->input('RecordingDuration', 0) ?: null,
                'outcome' => $voicemail ? 'voicemail' : $call->outcome,
            ])->save();
            if ($voicemail) {
                $labels = $call->subject_type ? RecordSubject::labels(collect([$call])) : [];
                $who = $labels["{$call->subject_type}:{$call->subject_id}"] ?? ($call->phone ? PhoneNumber::display($call->phone) : 'an unknown number');
                // A voicemail left on someone's direct line also tells them.
                $to = collect($this->phoneUsers())->push($call->direction === 'inbound' ? $call->user_id : null)->filter()->unique()->values();
                CrmNotification::send($to, null, 'voicemail', "New voicemail from {$who}", null, '/admin/phone?view=calls');
            }
        }

        return response()->noContent();
    }

    /** The staff member answered their own phone: now dial the customer from the business number. */
    public function connect(Request $request): Response
    {
        $this->verify($request, 'voice/connect');
        $call = $this->callFrom($request);
        if (! $call || ! $call->phone) {
            return $this->twiml($this->say('Sorry, this call could not be connected.').'<Hangup/>');
        }
        $call->forceFill(['status' => 'in-progress'])->save();
        $record = PhoneSettings::read()['record_calls']
            ? ' record="record-from-answer-dual" recordingStatusCallback="'.$this->attr(Twilio::webhookUrl('voice/recording', ['call' => $call->id])).'"' : '';

        return $this->twiml($this->say('Connecting your call.').'<Dial callerId="'.$this->attr(Twilio::from()).'" action="'
            .$this->attr(Twilio::webhookUrl('voice/dialed', ['call' => $call->id])).'"'.$record.'><Number>'.$this->attr($call->phone).'</Number></Dial>');
    }

    /** How the customer leg of a placed call ended. */
    public function dialed(Request $request): Response
    {
        $this->verify($request, 'voice/dialed');
        $call = $this->callFrom($request);
        $status = (string) $request->input('DialCallStatus', '');
        $call?->forceFill([
            'status' => in_array($status, ['completed', 'busy', 'no-answer', 'failed', 'canceled'], true) ? $status : 'completed',
            'outcome' => match ($status) {
                'completed', 'answered' => 'answered', 'busy' => 'busy', default => 'no_answer'
            },
            'duration_seconds' => (int) $request->input('DialCallDuration', 0) ?: null,
            'duration_minutes' => $this->minutes($request->input('DialCallDuration')),
        ])->save();

        return $this->twiml('<Hangup/>');
    }

    /** Status of the staff leg of a placed call (or of an incoming call). */
    public function status(Request $request): Response
    {
        $this->verify($request, 'voice/status');
        $call = $this->callFrom($request);
        $status = (string) $request->input('CallStatus', '');
        if ($call && in_array($status, ['queued', 'initiated', 'ringing', 'in-progress', 'completed', 'busy', 'failed', 'no-answer', 'canceled'], true)) {
            $call->forceFill(['status' => $status])->save();
        }

        return response()->noContent();
    }

    private function voicemail(CallLog $call, array $settings): string
    {
        if (! $settings['voicemail']) {
            return '<Hangup/>';
        }

        return $this->say($settings['voicemail_prompt']).'<Record maxLength="180" playBeep="true" timeout="5" recordingStatusCallback="'
            .$this->attr(Twilio::webhookUrl('voice/recording', ['call' => $call->id, 'voicemail' => 1])).'" action="'
            .$this->attr(Twilio::webhookUrl('voice/done')).'"/>';
    }

    /** Ends the call after a voicemail. */
    public function done(Request $request): Response
    {
        $this->verify($request, 'voice/done');

        return $this->twiml('<Hangup/>');
    }

    private function callFrom(Request $request): ?CallLog
    {
        $id = $request->query('call');

        return is_string($id) && ctype_digit($id) ? CallLog::query()->find((int) $id) : null;
    }

    private function minutes(mixed $seconds): ?int
    {
        $seconds = (int) $seconds;

        return $seconds > 0 ? min(600, (int) ceil($seconds / 60)) : null;
    }

    /** @return list<int> staff who may use the phone, for notices */
    private function phoneUsers(): array
    {
        return User::query()->whereIn('role', ['admin', 'staff'])->whereNull('disabled_at')->get()
            ->filter(fn (User $user): bool => $user->hasPermission(Permissions::PHONE_USE))->pluck('id')->all();
    }

    private function verify(Request $request, string $path): void
    {
        abort_unless(Twilio::enabled() && Twilio::validRequest($request, $path), 403);
    }

    private function say(string $text): string
    {
        return '<Say>'.htmlspecialchars($text, ENT_XML1 | ENT_QUOTES, 'UTF-8').'</Say>';
    }

    private function attr(string $value): string
    {
        return htmlspecialchars($value, ENT_XML1 | ENT_QUOTES, 'UTF-8');
    }

    private function twiml(string $body): Response
    {
        return response('<?xml version="1.0" encoding="UTF-8"?><Response>'.$body.'</Response>', 200, ['Content-Type' => 'text/xml']);
    }
}
