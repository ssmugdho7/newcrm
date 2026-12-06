<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Models\TrainingArticle;
use App\Models\TrainingBook;
use App\Models\User;
use App\Support\Permissions;
use App\Support\SafeHtml;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Training manuals (legacy training_manual module). Staff read the books open to them; customers
 * read the customer guides in the portal. training.manage writes books and articles, sees drafts
 * and every book, and chooses who reads each book.
 */
class TrainingController extends Controller
{
    /** The books this person may read. With ?q=, also the articles that match every word. */
    public function index(Request $request): JsonResponse
    {
        $input = $request->validate(['q' => ['nullable', 'string', 'max:100']]);
        $user = $request->user();
        $manage = $this->canManage($user);

        $books = TrainingBook::query()->readableBy($user)
            ->withCount(['articles' => fn (Builder $articles) => $articles->readableBy($user)])
            ->when($manage, fn (Builder $query) => $query->withCount('members'))
            ->when(! $manage, fn (Builder $query) => $query->whereHas('articles', fn (Builder $articles) => $articles->readableBy($user)))
            ->orderBy('position')->orderBy('name')->get();

        $results = null;
        if (filled($input['q'] ?? null)) {
            $query = TrainingArticle::query()->readableBy($user)->with('book:id,name');
            foreach (array_slice(array_filter(preg_split('/\s+/u', trim($input['q'])) ?: []), 0, 6) as $word) {
                $like = '%'.addcslashes($word, '\\%_').'%';
                $query->where(fn (Builder $inner) => $inner->where('title', 'like', $like)->orWhere('summary', 'like', $like)->orWhere('body', 'like', $like));
            }
            $results = $query->orderBy('title')->limit(50)->get()->map(fn (TrainingArticle $article) => $this->summary($article, $manage))->all();
        }

        return response()->json([
            'data' => $books->map(fn (TrainingBook $book) => $this->book($book, $manage))->all(),
            'results' => $results,
            'can_manage' => $manage,
        ]);
    }

    public function showBook(Request $request, TrainingBook $book): JsonResponse
    {
        $user = $request->user();
        $manage = $this->canManage($user);
        if (! TrainingBook::query()->readableBy($user)->whereKey($book->id)->exists()) {
            abort(404);
        }
        $articles = $book->articles()->readableBy($user)->orderBy('position')->orderBy('id')->get();
        if (! $manage && $articles->isEmpty()) {
            abort(404);
        }
        $book->setAttribute('articles_count', $articles->count());
        $data = $this->book($book, $manage) + [
            'articles' => $articles->map(fn (TrainingArticle $article) => $this->summary($article->setRelation('book', $book), $manage))->all(),
        ];
        if ($manage) {
            $data['members'] = $book->members()->orderBy('name')->get(['users.id', 'users.name'])->map(fn (User $member) => ['id' => $member->id, 'name' => $member->name])->all();
        }

        return response()->json(['data' => $data, 'can_manage' => $manage]);
    }

    /** Opening an article counts a view, except for the people who manage training. */
    public function showArticle(Request $request, TrainingArticle $article): JsonResponse
    {
        $user = $request->user();
        $manage = $this->canManage($user);
        if (! TrainingArticle::query()->readableBy($user)->whereKey($article->id)->exists()) {
            abort(404);
        }
        if (! $manage) {
            TrainingArticle::query()->whereKey($article->id)->increment('views');
            $article->views++;
        }

        return response()->json(['data' => $this->full($article, $manage), 'can_manage' => $manage]);
    }

    public function storeBook(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::TRAINING_MANAGE);
        [$fields, $members] = $this->bookInput($request);
        $book = DB::transaction(function () use ($fields, $members, $request): TrainingBook {
            $book = TrainingBook::query()->create($fields + [
                'position' => (int) TrainingBook::query()->max('position') + 1,
                'created_by' => $request->user()->id,
                'updated_by' => $request->user()->id,
            ]);
            $book->members()->sync($members);

            return $book;
        });

        return response()->json(['data' => $this->book($book->loadCount('articles'), true)], 201);
    }

    public function updateBook(Request $request, TrainingBook $book): JsonResponse
    {
        Gate::authorize(Permissions::TRAINING_MANAGE);
        [$fields, $members] = $this->bookInput($request);
        DB::transaction(function () use ($book, $fields, $members, $request): void {
            $book->update($fields + ['updated_by' => $request->user()->id]);
            $book->members()->sync($members);
        });

        return response()->json(['data' => $this->book($book->loadCount('articles'), true)]);
    }

    /** Only an empty book can be deleted, so no article is lost by accident. */
    public function destroyBook(Request $request, TrainingBook $book): Response
    {
        Gate::authorize(Permissions::TRAINING_MANAGE);
        $request->validate(['confirmation' => ['required', 'string', Rule::in(['DELETE'])]]);
        if ($book->articles()->exists()) {
            throw ValidationException::withMessages(['book' => 'Move or delete this book\'s articles first.']);
        }
        $book->delete();

        return response()->noContent();
    }

    public function storeArticle(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::TRAINING_MANAGE);
        $fields = $this->articleInput($request);
        $article = TrainingArticle::query()->create($fields + [
            'position' => (int) TrainingArticle::query()->where('training_book_id', $fields['training_book_id'])->max('position') + 1,
            'created_by' => $request->user()->id,
            'updated_by' => $request->user()->id,
        ]);

        return response()->json(['data' => $this->full($article, true)], 201);
    }

    public function updateArticle(Request $request, TrainingArticle $article): JsonResponse
    {
        Gate::authorize(Permissions::TRAINING_MANAGE);
        $fields = $this->articleInput($request);
        if ($fields['training_book_id'] !== $article->training_book_id) {
            $fields['position'] = (int) TrainingArticle::query()->where('training_book_id', $fields['training_book_id'])->max('position') + 1;
        }
        $article->update($fields + ['updated_by' => $request->user()->id]);

        return response()->json(['data' => $this->full($article->refresh(), true)]);
    }

    public function destroyArticle(Request $request, TrainingArticle $article): Response
    {
        Gate::authorize(Permissions::TRAINING_MANAGE);
        $request->validate(['confirmation' => ['required', 'string', Rule::in(['DELETE'])]]);
        $article->delete();

        return response()->noContent();
    }

    private function canManage(User $user): bool
    {
        return $user->isStaff() && $user->hasPermission(Permissions::TRAINING_MANAGE);
    }

    /** @return array{0: array<string, mixed>, 1: list<int>} */
    private function bookInput(Request $request): array
    {
        $input = $request->validate([
            'name' => ['required', 'string', 'max:191'],
            'description' => ['nullable', 'string', 'max:2000'],
            'everyone' => ['sometimes', 'boolean'],
            'customer_visible' => ['sometimes', 'boolean'],
            'member_ids' => ['sometimes', 'array', 'max:500'],
            'member_ids.*' => ['integer', 'distinct', Rule::exists('users', 'id')->whereIn('role', [UserRole::Staff->value, UserRole::Admin->value])],
        ]);
        $everyone = (bool) ($input['everyone'] ?? true);

        return [[
            'name' => trim($input['name']),
            'description' => filled($input['description'] ?? null) ? trim($input['description']) : null,
            'everyone' => $everyone,
            'customer_visible' => (bool) ($input['customer_visible'] ?? false),
        ], $everyone ? [] : array_values(array_map('intval', $input['member_ids'] ?? []))];
    }

    /** @return array<string, mixed> */
    private function articleInput(Request $request): array
    {
        $input = $request->validate([
            'title' => ['required', 'string', 'max:191'],
            'training_book_id' => ['required', 'integer', Rule::exists('training_books', 'id')],
            'summary' => ['nullable', 'string', 'max:500'],
            'body' => ['required', 'string', 'max:1000000'],
            'for_customers' => ['sometimes', 'boolean'],
            'published' => ['sometimes', 'boolean'],
        ]);
        $body = SafeHtml::clean($input['body']);
        if (SafeHtml::text($body) === '' && ! str_contains($body, '<img') && ! str_contains($body, '<iframe')) {
            throw ValidationException::withMessages(['body' => 'Write the article.']);
        }

        return [
            'title' => trim($input['title']),
            'training_book_id' => (int) $input['training_book_id'],
            'summary' => filled($input['summary'] ?? null) ? trim($input['summary']) : null,
            'body' => $body,
            'for_customers' => (bool) ($input['for_customers'] ?? false),
            'published' => (bool) ($input['published'] ?? true),
        ];
    }

    /** @return array<string, mixed> */
    private function book(TrainingBook $book, bool $manage): array
    {
        $data = [
            'id' => $book->id,
            'name' => $book->name,
            'description' => $book->description,
            'articles_count' => (int) $book->articles_count,
        ];

        return $manage ? $data + [
            'everyone' => $book->everyone,
            'customer_visible' => $book->customer_visible,
            'members_count' => (int) ($book->members_count ?? $book->members()->count()),
        ] : $data;
    }

    /** @return array<string, mixed> */
    private function summary(TrainingArticle $article, bool $manage): array
    {
        $data = [
            'id' => $article->id,
            'title' => $article->title,
            'summary' => $article->summary ?? SafeHtml::text($article->body, 180),
            'book' => ['id' => $article->book->id, 'name' => $article->book->name],
            'updated_at' => $article->updated_at?->toIso8601String(),
        ];

        return $manage ? $data + [
            'for_customers' => $article->for_customers,
            'published' => $article->published,
            'views' => $article->views,
        ] : $data;
    }

    /** @return array<string, mixed> */
    private function full(TrainingArticle $article, bool $manage): array
    {
        $article->loadMissing('book:id,name');

        return $this->summary($article, $manage) + [
            'body' => $article->body,
            'created_at' => $article->created_at?->toIso8601String(),
        ] + ($manage ? ['own_summary' => $article->summary] : []);
    }
}
