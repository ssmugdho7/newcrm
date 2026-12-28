<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\KnowledgeBaseArticle;
use App\Models\KnowledgeBaseGroup;
use App\Support\Permissions;
use App\Support\SafeHtml;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * The staff knowledge base. Reading needs knowledge_base.view (staff-only articles included);
 * writing, hiding and deleting articles and groups needs knowledge_base.manage.
 */
class KnowledgeBaseController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::KNOWLEDGE_BASE_VIEW);
        $input = $request->validate([
            'q' => ['nullable', 'string', 'max:100'],
            'group' => ['nullable', 'integer', 'min:1'],
            'visibility' => ['nullable', Rule::in(['public', 'staff', 'hidden'])],
            'page' => ['sometimes', 'integer', 'min:1'],
        ]);

        $query = KnowledgeBaseArticle::query()->with('group:id,name,color,active');
        if (isset($input['group'])) {
            $query->where('knowledge_base_group_id', $input['group']);
        }
        match ($input['visibility'] ?? null) {
            'public' => $query->published(),
            'staff' => $query->where('staff_only', true),
            'hidden' => $query->where('active', false),
            default => null,
        };
        if (filled($input['q'] ?? null)) {
            self::search($query, $input['q']);
        }
        $page = $query->orderBy('knowledge_base_group_id')->orderBy('position')->orderBy('id')->paginate(30)->withQueryString();

        return response()->json([
            'data' => collect($page->items())->map(fn (KnowledgeBaseArticle $article) => $this->summary($article))->all(),
            'groups' => KnowledgeBaseGroup::query()->withCount('articles')->orderBy('position')->orderBy('name')->get()
                ->map(fn (KnowledgeBaseGroup $group) => $this->group($group))->all(),
            'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total()],
        ]);
    }

    public function show(KnowledgeBaseArticle $article): JsonResponse
    {
        Gate::authorize(Permissions::KNOWLEDGE_BASE_VIEW);

        return response()->json(['data' => $this->full($article)]);
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::KNOWLEDGE_BASE_MANAGE);
        $fields = $this->input($request);
        $article = KnowledgeBaseArticle::query()->create($fields + [
            'slug' => KnowledgeBaseArticle::uniqueSlug('knowledge_base_articles', $fields['subject']),
            'position' => (int) KnowledgeBaseArticle::query()->where('knowledge_base_group_id', $fields['knowledge_base_group_id'])->max('position') + 1,
            'created_by' => $request->user()->id,
            'updated_by' => $request->user()->id,
        ]);

        return response()->json(['data' => $this->full($article)], 201);
    }

    /** The slug stays as it was, so links people saved keep working. */
    public function update(Request $request, KnowledgeBaseArticle $article): JsonResponse
    {
        Gate::authorize(Permissions::KNOWLEDGE_BASE_MANAGE);
        $article->update($this->input($request) + ['updated_by' => $request->user()->id]);

        return response()->json(['data' => $this->full($article)]);
    }

    public function destroy(Request $request, KnowledgeBaseArticle $article): Response
    {
        Gate::authorize(Permissions::KNOWLEDGE_BASE_MANAGE);
        $request->validate(['confirmation' => ['required', 'string', Rule::in(['DELETE'])]]);
        $article->delete();

        return response()->noContent();
    }

    public function storeGroup(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::KNOWLEDGE_BASE_MANAGE);
        $fields = $this->groupInput($request);
        $group = KnowledgeBaseGroup::query()->create($fields + [
            'slug' => KnowledgeBaseArticle::uniqueSlug('knowledge_base_groups', $fields['name'], null, 160),
            'position' => (int) KnowledgeBaseGroup::query()->max('position') + 1,
        ]);

        return response()->json(['data' => $this->group($group->loadCount('articles'))], 201);
    }

    public function updateGroup(Request $request, KnowledgeBaseGroup $group): JsonResponse
    {
        Gate::authorize(Permissions::KNOWLEDGE_BASE_MANAGE);
        $group->update($this->groupInput($request, $group));

        return response()->json(['data' => $this->group($group->loadCount('articles'))]);
    }

    /** Only an empty group can be deleted, so no article is lost by accident. */
    public function destroyGroup(Request $request, KnowledgeBaseGroup $group): Response
    {
        Gate::authorize(Permissions::KNOWLEDGE_BASE_MANAGE);
        $request->validate(['confirmation' => ['required', 'string', Rule::in(['DELETE'])]]);
        if ($group->articles()->exists()) {
            throw ValidationException::withMessages(['group' => 'Move or delete this group\'s articles first.']);
        }
        $group->delete();

        return response()->noContent();
    }

    /** Matches every word of $terms in the subject or the article text. */
    public static function search(Builder $query, string $terms): void
    {
        $words = array_slice(array_filter(preg_split('/\s+/u', trim($terms)) ?: []), 0, 6);
        foreach ($words as $word) {
            $like = '%'.addcslashes($word, '\\%_').'%';
            $query->where(fn (Builder $inner) => $inner->where('subject', 'like', $like)->orWhere('body', 'like', $like));
        }
    }

    /** @return array<string, mixed> */
    private function input(Request $request): array
    {
        $input = $request->validate([
            'subject' => ['required', 'string', 'max:191'],
            'knowledge_base_group_id' => ['required', 'integer', Rule::exists('knowledge_base_groups', 'id')],
            'body' => ['required', 'string', 'max:500000'],
            'active' => ['sometimes', 'boolean'],
            'staff_only' => ['sometimes', 'boolean'],
        ]);
        $body = SafeHtml::clean($input['body']);
        if (SafeHtml::text($body) === '' && ! str_contains($body, '<img') && ! str_contains($body, '<iframe')) {
            throw ValidationException::withMessages(['body' => 'Write the article.']);
        }

        return [
            'subject' => trim($input['subject']),
            'knowledge_base_group_id' => (int) $input['knowledge_base_group_id'],
            'body' => $body,
            'active' => (bool) ($input['active'] ?? true),
            'staff_only' => (bool) ($input['staff_only'] ?? false),
        ];
    }

    /** @return array<string, mixed> */
    private function groupInput(Request $request, ?KnowledgeBaseGroup $group = null): array
    {
        $input = $request->validate([
            'name' => ['required', 'string', 'max:150', Rule::unique('knowledge_base_groups', 'name')->ignore($group?->id)],
            'description' => ['nullable', 'string', 'max:2000'],
            'color' => ['nullable', 'string', 'regex:/^#[0-9a-fA-F]{6}$/'],
            'active' => ['sometimes', 'boolean'],
            'position' => ['sometimes', 'integer', 'min:0', 'max:100000'],
        ]);

        $fields = array_filter([
            'name' => trim($input['name']),
            'description' => filled($input['description'] ?? null) ? trim($input['description']) : null,
            'color' => isset($input['color']) ? strtolower($input['color']) : null,
            'active' => (bool) ($input['active'] ?? true),
            'position' => $input['position'] ?? null,
        ], fn ($value, string $key) => $key !== 'position' || $value !== null, ARRAY_FILTER_USE_BOTH);

        // What a change leaves out stays as it is.
        return $group === null ? $fields : array_intersect_key($fields, $input);
    }

    /** @return array<string, mixed> */
    private function summary(KnowledgeBaseArticle $article): array
    {
        return [
            'id' => $article->id,
            'subject' => $article->subject,
            'slug' => $article->slug,
            'excerpt' => SafeHtml::text($article->body, 180),
            'group' => ['id' => $article->group->id, 'name' => $article->group->name, 'color' => $article->group->color],
            'active' => $article->active,
            'staff_only' => $article->staff_only,
            'public' => $article->active && ! $article->staff_only && $article->group->active,
            'views' => $article->views,
            'updated_at' => $article->updated_at?->toIso8601String(),
        ];
    }

    /** @return array<string, mixed> */
    private function full(KnowledgeBaseArticle $article): array
    {
        $article->loadMissing('group:id,name,color,active');

        return $this->summary($article) + [
            'body' => $article->body,
            'created_at' => $article->created_at?->toIso8601String(),
        ];
    }

    /** @return array<string, mixed> */
    private function group(KnowledgeBaseGroup $group): array
    {
        return [
            'id' => $group->id,
            'name' => $group->name,
            'slug' => $group->slug,
            'description' => $group->description,
            'color' => $group->color,
            'active' => $group->active,
            'position' => $group->position,
            'articles_count' => (int) $group->articles_count,
        ];
    }
}
