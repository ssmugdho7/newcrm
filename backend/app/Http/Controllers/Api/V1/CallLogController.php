<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\CallLog;
use App\Models\Lead;
use App\Models\User;
use App\Support\RecordSubject;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** Phone calls logged against leads and customers by anyone who can see them. */
class CallLogController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);
        $input = $request->validate([
            'subject_type' => ['required', Rule::in(CallLog::SUBJECTS)],
            'subject_id' => ['required', 'integer'],
        ]);
        RecordSubject::resolve($request->user(), $input['subject_type'], (int) $input['subject_id']);
        $rows = CallLog::query()->where('subject_type', $input['subject_type'])->where('subject_id', $input['subject_id'])
            ->with('user:id,name')->latest('called_at')->latest('id')->limit(100)->get();

        return response()->json(['data' => $rows->map(fn (CallLog $call): array => $this->present($call, $request->user()))]);
    }

    public function store(Request $request): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);
        $input = $request->validate([
            'subject_type' => ['required', Rule::in(CallLog::SUBJECTS)],
            'subject_id' => ['required', 'integer'],
            'direction' => ['required', Rule::in(CallLog::DIRECTIONS)],
            'outcome' => ['required', Rule::in(CallLog::OUTCOMES)],
            'phone' => ['nullable', 'string', 'max:50'],
            'duration_minutes' => ['nullable', 'integer', 'min:0', 'max:600'],
            'notes' => ['nullable', 'string', 'max:5000'],
            'called_at' => ['sometimes', 'date'],
        ]);
        $subject = RecordSubject::resolve($request->user(), $input['subject_type'], (int) $input['subject_id']);
        $calledAt = isset($input['called_at']) ? CarbonImmutable::parse($input['called_at']) : now();
        if ($calledAt->greaterThan(now()->addMinutes(5)) || $calledAt->lessThan(now()->subYear())) {
            throw ValidationException::withMessages(['called_at' => 'Choose a time within the past year.']);
        }
        $call = new CallLog;
        $call->forceFill([
            'subject_type' => $subject->type,
            'subject_id' => $subject->record->getKey(),
            'user_id' => $request->user()->id,
            'direction' => $input['direction'],
            'outcome' => $input['outcome'],
            'phone' => isset($input['phone']) ? trim($input['phone']) ?: null : null,
            'duration_minutes' => $input['duration_minutes'] ?? null,
            'notes' => isset($input['notes']) ? trim($input['notes']) ?: null : null,
            'called_at' => $calledAt,
        ])->save();
        if ($subject->record instanceof Lead) {
            LeadController::contacted($subject->record, $calledAt);
        }

        return response()->json(['data' => $this->present($call->load('user:id,name'), $request->user())], 201);
    }

    public function destroy(Request $request, int $call): Response
    {
        abort_unless($request->user()->isStaff(), 403);
        $record = CallLog::findOrFail($call);
        RecordSubject::resolve($request->user(), $record->subject_type, $record->subject_id);
        abort_unless($this->canDelete($record, $request->user()), 403);
        $record->moveToTrash($request->user());

        return response()->noContent();
    }

    private function canDelete(CallLog $call, User $user): bool
    {
        return $call->user_id === $user->id || $user->isAdmin();
    }

    /** @return array<string, mixed> */
    private function present(CallLog $call, User $viewer): array
    {
        return [
            'id' => $call->id,
            'direction' => $call->direction,
            'outcome' => $call->outcome,
            'phone' => $call->phone,
            'duration_minutes' => $call->duration_minutes,
            'notes' => $call->notes,
            'called_at' => $call->called_at->toISOString(),
            'by' => $call->user ? ['id' => $call->user->id, 'name' => $call->user->name] : null,
            'can_delete' => $this->canDelete($call, $viewer),
            // Calls through the business number (live or imported).
            'status' => $call->status,
            'disposition' => $call->disposition,
            'duration_seconds' => $call->duration_seconds,
            'has_recording' => $call->recording_sid !== null || $call->recording_path !== null,
        ];
    }
}
