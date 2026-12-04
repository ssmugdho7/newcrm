<?php

namespace App\Http\Middleware;

use App\Enums\UserRole;
use App\Modules\AddonInstallations;
use App\Modules\AddonRegistry;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class RequireHostingAdministrator
{
    public function __construct(private readonly AddonInstallations $addons) {}

    public function handle(Request $request, Closure $next): Response
    {
        abort_unless($request->user()?->role === UserRole::Admin, 403);

        abort_unless($this->addons->enabled(AddonRegistry::HOSTING, $this->addons->records()), 404);

        return $next($request);
    }
}
