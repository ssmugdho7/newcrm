<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Agreement;
use App\Models\AgreementTemplate;
use App\Models\ContentImage;
use App\Support\AgreementMerge;
use App\Support\Permissions;
use App\Support\SafeHtml;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Contract and proposal templates, like the legacy CRM's: staff with sales.view read and insert
 * them; staff with sales.manage add, change and delete them. Plus the merge fields staff can insert.
 */
class AgreementTemplateController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::SALES_VIEW);
        $input = $request->validate([
            'kind' => ['nullable', Rule::in(Agreement::KINDS)],
            'q' => ['nullable', 'string', 'max:100'],
        ]);
        $query = AgreementTemplate::query()->with('editor:id,name')->orderBy('name')->orderBy('id');
        if (isset($input['kind'])) {
            $query->where('kind', $input['kind']);
        }
        if (filled($input['q'] ?? null)) {
            $term = '%'.addcslashes(trim($input['q']), '%_\\').'%';
            $query->where(fn (Builder $inner) => $inner->where('name', 'like', $term)->orWhere('content', 'like', $term));
        }

        return response()->json([
            'data' => $query->limit(200)->get()->map(fn (AgreementTemplate $template) => $this->present($template, false))->all(),
            'can_manage' => Gate::allows(Permissions::SALES_MANAGE),
        ]);
    }

    public function show(int $template): JsonResponse
    {
        Gate::authorize(Permissions::SALES_VIEW);

        return response()->json(['data' => $this->present(AgreementTemplate::query()->with('editor:id,name')->findOrFail($template), true)]);
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $input = $request->validate($this->rules() + ['kind' => ['required', Rule::in(Agreement::KINDS)]]);
        $template = new AgreementTemplate(['kind' => $input['kind'], 'name' => trim($input['name']), ...AgreementMerge::content($input['content'], $input['content_format'] ?? 'text')]);
        $template->forceFill(['created_by' => $request->user()->id, 'updated_by' => $request->user()->id])->save();

        return response()->json(['data' => $this->present($template->load('editor:id,name'), true)], 201);
    }

    public function update(Request $request, int $template): JsonResponse
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $input = $request->validate($this->rules());
        $record = AgreementTemplate::query()->findOrFail($template);
        $record->fill(['name' => trim($input['name']), ...AgreementMerge::content($input['content'], $input['content_format'] ?? 'text')])->forceFill(['updated_by' => $request->user()->id])->save();

        return response()->json(['data' => $this->present($record->load('editor:id,name'), true)]);
    }

    public function destroy(Request $request, int $template): Response
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $record = AgreementTemplate::query()->findOrFail($template);
        if ($request->input('confirmation') !== 'DELETE') {
            throw ValidationException::withMessages(['confirmation' => 'Type DELETE exactly to delete this template.']);
        }
        $record->delete();

        return response()->noContent();
    }

    /** The merge fields staff can put in the text, with what each one is. */
    public function fields(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::SALES_VIEW);
        $input = $request->validate(['kind' => ['required', Rule::in(Agreement::KINDS)]]);

        return response()->json(['data' => AgreementMerge::catalog($input['kind']), 'can_add' => $request->user()->isAdmin()]);
    }

    /**
     * An image for formatted contract text (a logo or a diagram). It is stored once and served at
     * /content-images/{hash}, like help article images, so the customer's signing page can show it.
     */
    public function image(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $request->validate(['image' => ['required', 'file', 'max:'.intdiv(ContentImage::MAX_BYTES, 1024), 'mimetypes:'.implode(',', ContentImage::TYPES)]]);
        $file = $request->file('image');
        $mime = @getimagesize($file->getRealPath())['mime'] ?? null;
        if (! in_array($mime, ContentImage::TYPES, true)) {
            throw ValidationException::withMessages(['image' => 'Choose a JPEG, PNG, GIF or WebP image.']);
        }
        $hash = Str::random(40);
        Storage::disk('local')->putFileAs('content-images', $file, $hash);
        $image = new ContentImage;
        $image->forceFill(['hash' => $hash, 'mime' => $mime, 'size' => (int) $file->getSize(), 'created_at' => now()])->save();

        return response()->json(['data' => ['url' => $image->publicPath()]], 201);
    }

    private function rules(): array
    {
        return [
            'name' => ['required', 'string', 'max:180'],
            ...AgreementMerge::rules(),
        ];
    }

    /** @return array<string, mixed> */
    private function present(AgreementTemplate $template, bool $full): array
    {
        return [
            'id' => $template->id,
            'kind' => $template->kind,
            'name' => $template->name,
            'excerpt' => Str::limit(preg_replace('/\s+/u', ' ', $template->content_format === 'html' ? SafeHtml::text($template->content) : $template->content) ?? '', 220),
            'content' => $full ? $template->content : null,
            'content_format' => $template->content_format,
            'updated_at' => $template->updated_at?->toISOString(),
            'updated_by' => $template->editor?->name,
        ];
    }
}
