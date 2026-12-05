<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\KnowledgeBaseArticle;
use App\Models\KnowledgeBaseGroup;
use App\Support\SafeHtml;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * The public knowledge base, like the legacy CRM's /knowledge-base with
 * "knowledge_base_without_registration" on: anyone can read active articles in active groups
 * that aren't staff-only. Customers see the same articles in the portal.
 */
class PublicKnowledgeBaseController extends Controller
{
    /** Groups with their first articles; or, with q or group, the matching articles. */
    public function index(Request $request): JsonResponse
    {
        $input = $request->validate([
            'q' => ['nullable', 'string', 'max:100'],
            'group' => ['nullable', 'string', 'max:160'],
            'page' => ['sometimes', 'integer', 'min:1'],
        ]);
        $groups = KnowledgeBaseGroup::query()->where('active', true)
            ->withCount(['articles' => fn (Builder $query) => $query->where('active', true)->where('staff_only', false)])
            ->orderBy('position')->orderBy('name')->get()->filter(fn (KnowledgeBaseGroup $group) => $group->articles_count > 0)->values();

        $group = null;
        if (filled($input['group'] ?? null)) {
            $group = $groups->firstWhere('slug', $input['group']);
            abort_if($group === null, 404);
        }
        $searching = filled($input['q'] ?? null);

        $payload = ['groups' => $groups->map(fn (KnowledgeBaseGroup $item) => $this->group($item))->all()];
        if ($searching || $group) {
            $query = KnowledgeBaseArticle::query()->published()->with('group:id,name,slug,color');
            if ($group) {
                $query->where('knowledge_base_group_id', $group->id);
            }
            if ($searching) {
                KnowledgeBaseController::search($query, $input['q']);
            }
            $page = $query->orderBy('position')->orderBy('id')->paginate(30)->withQueryString();
            $payload['group'] = $group ? $this->group($group) : null;
            $payload['articles'] = collect($page->items())->map(fn (KnowledgeBaseArticle $article) => $this->summary($article))->all();
            $payload['meta'] = ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total()];
        } else {
            // The home page lists the first few articles of each group, as the legacy page did.
            $first = KnowledgeBaseArticle::query()->published()->with('group:id,name,slug,color')
                ->select(['id', 'knowledge_base_group_id', 'subject', 'slug', 'position'])
                ->whereIn('knowledge_base_group_id', $groups->pluck('id'))
                ->orderBy('position')->orderBy('id')->get()->groupBy('knowledge_base_group_id');
            $payload['groups'] = $groups->map(fn (KnowledgeBaseGroup $item) => $this->group($item) + [
                'articles' => ($first[$item->id] ?? collect())->take(5)->map(fn (KnowledgeBaseArticle $article) => ['subject' => $article->subject, 'slug' => $article->slug])->values()->all(),
            ])->all();
        }

        return response()->json(['data' => $payload]);
    }

    /** One article by its slug (the legacy /knowledge-base/article/{slug} link), with others from its group. */
    public function show(string $slug): JsonResponse
    {
        $article = KnowledgeBaseArticle::query()->published()->with('group:id,name,slug,color')->where('slug', $slug)->firstOrFail();
        DB::table('knowledge_base_articles')->where('id', $article->id)->increment('views');

        $related = KnowledgeBaseArticle::query()->published()->where('knowledge_base_group_id', $article->knowledge_base_group_id)
            ->whereKeyNot($article->id)->orderBy('position')->orderBy('id')->limit(6)->get(['subject', 'slug']);

        return response()->json(['data' => $this->summary($article) + [
            'body' => $article->body,
            'updated_at' => $article->updated_at?->toIso8601String(),
            'related' => $related->map(fn (KnowledgeBaseArticle $item) => ['subject' => $item->subject, 'slug' => $item->slug])->all(),
        ]]);
    }

    /** @return array<string, mixed> */
    private function summary(KnowledgeBaseArticle $article): array
    {
        return [
            'subject' => $article->subject,
            'slug' => $article->slug,
            'excerpt' => SafeHtml::text($article->body, 180),
            'group' => ['name' => $article->group->name, 'slug' => $article->group->slug, 'color' => $article->group->color],
        ];
    }

    /** @return array<string, mixed> */
    private function group(KnowledgeBaseGroup $group): array
    {
        return [
            'name' => $group->name,
            'slug' => $group->slug,
            'description' => $group->description,
            'color' => $group->color,
            'articles_count' => (int) $group->articles_count,
        ];
    }
}
