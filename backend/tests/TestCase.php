<?php

namespace Tests;

use Illuminate\Foundation\Application;
use Illuminate\Foundation\Testing\TestCase as BaseTestCase;
use LogicException;

abstract class TestCase extends BaseTestCase
{
    public function createApplication(): Application
    {
        $app = parent::createApplication();
        $connection = $app['config']->get('database.default');
        $database = $app['config']->get("database.connections.{$connection}");

        $inMemory = $connection === 'sqlite' && $database['database'] === ':memory:';
        $localTestDatabase = $connection === 'mysql'
            && $database['database'] === 'smart_choice_crm_testing'
            && $database['host'] === '127.0.0.1'
            && empty($database['url'])
            && empty($database['unix_socket']);

        if (! $app->environment('testing') || (! $inMemory && ! $localTestDatabase)) {
            throw new LogicException('Tests require in-memory SQLite or the dedicated local MySQL test schema.');
        }

        return $app;
    }
}
