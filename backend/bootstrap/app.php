<?php

use App\Http\Middleware\EnsureUserHasRole;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\Log;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__ . '/../routes/web.php',
        api: __DIR__ . '/../routes/api.php',
        commands: __DIR__ . '/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->alias([
            'role' => EnsureUserHasRole::class,
        ]);
    })
    ->withExceptions(function (Exceptions $exceptions) {
        $exceptions->render(function (QueryException $e, Request $request) {
            if (!$request->is('api/*')) {
                return null;
            }

            $sqlState = $e->errorInfo[0] ?? null;

            if ($sqlState === '23503') {
                Log::channel('db_errors')->warning('Foreign key violation', [
                    'sql' => $e->getSql(),
                    'bindings' => $e->getBindings(),
                    'message' => $e->getMessage(),
                    'url' => $request->fullUrl(),
                    'user_id' => optional($request->user())->id,
                ]);

                return response()->json([
                    'message' => 'Data tidak dapat dihapus karena masih digunakan oleh data lain.',
                ], 422);
            }

            return null;
        });
    })->create();
