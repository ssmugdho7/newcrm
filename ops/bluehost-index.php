<?php

use Illuminate\Http\Request;

define('LARAVEL_START', microtime(true));

$release = realpath(dirname(__DIR__, 2).'/newcrm-api/current');
if ($release === false) {
    http_response_code(503);
    exit('CRM API is being provisioned.');
}

if (is_file($maintenance = $release.'/storage/framework/maintenance.php')) {
    require $maintenance;
}

require $release.'/vendor/autoload.php';
$app = require $release.'/bootstrap/app.php';
$app->usePublicPath(__DIR__)->handleRequest(Request::capture());
