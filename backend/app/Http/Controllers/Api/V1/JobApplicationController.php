<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Models\CompanyProfile;
use App\Models\CrmNotification;
use App\Models\JobApplication;
use App\Models\JobApplicationFile;
use App\Models\User;
use App\Support\BusinessDay;
use App\Support\Permissions;
use App\Support\Telegram\TelegramAlerts;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\File;
use Symfony\Component\HttpFoundation\StreamedResponse;
use Throwable;

/**
 * The public job application (legacy Recruitment form) and the staff list of applicants. Applications hold
 * personal details, so only staff with "Manage team and payroll" (and administrators) can see them.
 */
class JobApplicationController extends Controller
{
    private const FILE_TYPES = ['pdf', 'doc', 'docx', 'txt', 'jpg', 'jpeg', 'png', 'webp', 'heic'];

    public function publicShow(): JsonResponse
    {
        return response()->json(['data' => [
            'company' => CompanyProfile::current()->name ?: config('app.name'),
            'positions' => JobApplication::POSITIONS, 'employment' => JobApplication::EMPLOYMENT,
            'education' => JobApplication::EDUCATION, 'questions' => JobApplication::QUESTIONS,
        ]]);
    }

    public function publicSubmit(Request $request): JsonResponse
    {
        $input = $request->validate([
            'first_name' => ['required', 'string', 'max:100'],
            'last_name' => ['required', 'string', 'max:100'],
            'email' => ['required', 'email:filter', 'max:254'],
            'phone' => ['required', 'string', 'max:50'],
            'address' => ['nullable', 'string', 'max:300'],
            'position' => ['required', Rule::in(JobApplication::POSITIONS)],
            'experience' => ['required', 'string', 'max:50'],
            'available_on' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:'.BusinessDay::date()],
            'employment_type' => ['required', Rule::in(JobApplication::EMPLOYMENT)],
            'education' => ['nullable', Rule::in(JobApplication::EDUCATION)],
            'skills' => ['nullable', 'string', 'max:500'],
            'answers' => ['required', 'array:'.implode(',', array_keys(JobApplication::QUESTIONS))],
            ...collect(JobApplication::QUESTIONS)->mapWithKeys(fn (string $question, string $key): array => ["answers.{$key}" => ['required', Rule::in(['yes', 'no'])]])->all(),
            'about' => ['nullable', 'string', 'max:3000'],
            'reference' => ['nullable', 'string', 'max:200'],
            'emergency_contact' => ['nullable', 'string', 'max:200'],
            'resume' => ['nullable', File::types(self::FILE_TYPES)->max(10240)],
            'license' => ['nullable', File::types(self::FILE_TYPES)->max(10240)],
            'signed_name' => ['required', 'string', 'max:200'],
            'agree' => ['accepted'],
            'company_fax' => ['nullable', 'string', 'max:255'],
        ], ['answers.required' => 'Answer every question.', 'answers.*.required' => 'Answer this question.', 'agree.accepted' => 'Confirm that your answers are true.']);
        $done = response()->json(['data' => ['message' => 'Thank you for applying. We read every application and will contact you if there is a fit.']], 201);
        // Honeypot: people never see this field, so a value means a bot. Answer as if it worked.
        if (filled($input['company_fax'] ?? null)) {
            return $done;
        }
        $text = fn (string $key): ?string => trim((string) ($input[$key] ?? '')) ?: null;
        $application = new JobApplication([
            'first_name' => trim($input['first_name']), 'last_name' => trim($input['last_name']),
            'email' => mb_strtolower(trim($input['email'])), 'phone' => trim($input['phone']), 'address' => $text('address'),
            'position' => $input['position'], 'experience' => trim($input['experience']), 'available_on' => $input['available_on'] ?? null,
            'employment_type' => $input['employment_type'], 'education' => $input['education'] ?? null,
            'skills' => array_slice(array_values(array_filter(array_map(fn (string $skill): string => Str::limit(trim($skill), 60, ''), explode(',', (string) ($input['skills'] ?? ''))))), 0, 20),
            'answers' => collect(JobApplication::QUESTIONS)->map(fn (string $question, string $key): string => $input['answers'][$key])->all(),
            'about' => $text('about'), 'reference' => $text('reference'), 'emergency_contact' => $text('emergency_contact'),
            'signed_name' => trim($input['signed_name']), 'signed_at' => now(), 'signed_ip' => $request->ip(), 'status' => 'new',
        ]);
        $stored = [];
        try {
            DB::transaction(function () use ($application, $request, &$stored): void {
                $application->save();
                foreach (['resume', 'license'] as $kind) {
                    if (($upload = $request->file($kind)) instanceof UploadedFile) {
                        $stored[] = $this->store($application, $kind, $upload);
                    }
                }
            });
        } catch (Throwable $error) {
            Storage::disk('local')->delete($stored);

            throw $error;
        }
        $title = "New job application: {$application->name()}";
        CrmNotification::send($this->reviewers(), null, 'job.application', $title, $application->position, "/admin/applicants/{$application->id}");
        TelegramAlerts::notify('job_application', $title, $application->position, "/admin/applicants/{$application->id}");

        return $done;
    }

    public function index(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::HR_MANAGE);
        $input = $request->validate([
            'status' => ['sometimes', 'nullable', Rule::in(array_keys(JobApplication::STATUSES))],
            'q' => ['sometimes', 'nullable', 'string', 'max:100'],
            'page' => ['sometimes', 'integer', 'min:1', 'max:9999'],
        ]);
        $query = JobApplication::query()->withCount('files');
        if (filled($input['status'] ?? null)) {
            $query->where('status', $input['status']);
        }
        if (filled($input['q'] ?? null)) {
            $like = '%'.addcslashes(trim($input['q']), '%_\\').'%';
            $query->where(fn ($match) => $match->whereLike('first_name', $like)->orWhereLike('last_name', $like)->orWhereLike('email', $like)
                ->orWhereLike('phone', $like)->orWhereLike('position', $like));
        }
        $page = $query->orderByDesc('created_at')->orderByDesc('id')->paginate(30);

        return response()->json([
            'data' => collect($page->items())->map(fn (JobApplication $a): array => [
                'id' => $a->id, 'name' => $a->name(), 'position' => $a->position, 'status' => $a->status, 'rating' => $a->rating,
                'phone' => $a->phone, 'email' => $a->email, 'files' => $a->files_count, 'applied_at' => $a->created_at?->toISOString(),
            ]),
            'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total(),
                'statuses' => JobApplication::STATUSES, 'counts' => JobApplication::query()->selectRaw('status, count(*) as total')->groupBy('status')->pluck('total', 'status')],
        ]);
    }

    public function show(int $application): JsonResponse
    {
        Gate::authorize(Permissions::HR_MANAGE);

        return response()->json(['data' => $this->present(JobApplication::query()->with(['files', 'reviewer:id,name'])->findOrFail($application))]);
    }

    public function update(Request $request, int $application): JsonResponse
    {
        Gate::authorize(Permissions::HR_MANAGE);
        $input = $request->validate([
            'status' => ['sometimes', Rule::in(array_keys(JobApplication::STATUSES))],
            'rating' => ['sometimes', 'nullable', 'integer', 'between:1,5'],
            'staff_notes' => ['sometimes', 'nullable', 'string', 'max:10000'],
        ]);
        $record = JobApplication::query()->findOrFail($application);
        $record->fill(array_map(fn ($value) => is_string($value) ? (trim($value) ?: null) : $value, $input));
        $record->reviewed_by = $request->user()->id;
        $record->save();

        return response()->json(['data' => $this->present($record->load(['files', 'reviewer:id,name']))]);
    }

    /** Removes the application and its files for good, for example when someone asks to be forgotten. */
    public function destroy(Request $request, int $application): Response
    {
        Gate::authorize(Permissions::HR_MANAGE);
        $request->validate(['confirmation' => ['required', 'string', Rule::in(['DELETE'])]]);
        $record = JobApplication::query()->with('files')->findOrFail($application);
        $paths = $record->files->map(fn (JobApplicationFile $file): string => $file->storagePath())->all();
        $record->delete();
        Storage::disk('local')->delete($paths);

        return response()->noContent();
    }

    public function download(int $application, int $file): StreamedResponse
    {
        Gate::authorize(Permissions::HR_MANAGE);
        $item = JobApplicationFile::query()->where('job_application_id', $application)->findOrFail($file);
        $disk = Storage::disk('local');
        abort_unless($disk->exists($item->storagePath()), 404);

        return $disk->download($item->storagePath(), $item->name, [
            'Content-Type' => 'application/octet-stream', 'Cache-Control' => 'private, no-store', 'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    private function store(JobApplication $application, string $kind, UploadedFile $upload): string
    {
        $name = Str::limit(trim(preg_replace('/[\p{Cc}\/\\\\]+/u', '-', $upload->getClientOriginalName()) ?? ''), 180, '');
        $file = new JobApplicationFile([
            'job_application_id' => $application->id, 'kind' => $kind, 'blob_id' => (string) Str::uuid(), 'size' => $upload->getSize(),
            'name' => $name !== '' && $name !== '.' && $name !== '..' ? $name : ($kind === 'resume' ? 'Resume' : 'Driver license'),
        ]);
        abort_unless(Storage::disk('local')->putFileAs('job-applications', $upload, $file->blob_id), 503, 'The file could not be saved.');
        $file->save();

        return $file->storagePath();
    }

    /** @return array<string, mixed> */
    private function present(JobApplication $a): array
    {
        return [
            'id' => $a->id, 'name' => $a->name(), 'first_name' => $a->first_name, 'last_name' => $a->last_name, 'email' => $a->email, 'phone' => $a->phone,
            'address' => $a->address, 'position' => $a->position, 'experience' => $a->experience, 'available_on' => $a->available_on?->toDateString(),
            'employment_type' => $a->employment_type, 'education' => $a->education, 'skills' => $a->skills ?? [],
            'answers' => collect($a->answers ?? [])->map(fn (string $answer, string $key): array => ['question' => JobApplication::QUESTIONS[$key] ?? $key, 'answer' => $answer])->values(),
            'about' => $a->about, 'reference' => $a->reference, 'emergency_contact' => $a->emergency_contact,
            'signed_name' => $a->signed_name, 'signed_at' => $a->signed_at?->toISOString(), 'assessments' => $a->assessments,
            'status' => $a->status, 'rating' => $a->rating, 'staff_notes' => $a->staff_notes,
            'reviewed_by' => $a->reviewer?->name, 'applied_at' => $a->created_at?->toISOString(), 'updated_at' => $a->updated_at?->toISOString(),
            'files' => $a->files->map(fn (JobApplicationFile $f): array => ['id' => $f->id, 'kind' => $f->kind, 'name' => $f->name, 'size' => $f->size])->values(),
        ];
    }

    /** @return list<int> */
    private function reviewers(): array
    {
        return User::query()->whereNull('disabled_at')->where(fn ($query) => $query->where('role', UserRole::Admin)
            ->orWhere(fn ($staff) => $staff->where('role', UserRole::Staff)->whereJsonContains('permissions', Permissions::HR_MANAGE)))
            ->pluck('id')->all();
    }
}
