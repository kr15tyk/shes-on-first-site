<?php
declare(strict_types=1);
require_once __DIR__.'/pointer.php';
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
header('Vary: Accept');
try {
    $manifest = json_decode(file_get_contents(__DIR__.'/routes.json'), true, 16, JSON_THROW_ON_ERROR);
    $file = $_GET['file'] ?? '';
    $types = ['sitemap.xml' => 'application/xml'];
    foreach ($manifest['routes'] as $route) {
        $types[$route['html']] = 'text/html';
        $types[$route['md']] = 'text/markdown';
    }
    foreach (['snapshot','players','leaders','manifest','schedule'] as $key) {
        $types["data/wpbl/$key.json"] = 'application/json';
    }
    if (!is_string($file) || !isset($types[$file])) { http_response_code(404); exit; }
    [$active] = readPointer(__DIR__.'/current-'.$manifest['version']);
    $root = $active ? __DIR__.'/'.$active : dirname(__DIR__, 2);
    $stream = @fopen("$root/$file", 'rb');
    if (!$stream) throw new RuntimeException('Unavailable release');
    header('Content-Type: '.$types[$file].'; charset=UTF-8');
    header('X-WPBL-Release: '.($active ?? 'baseline'));
    if ($types[$file] === 'text/markdown' && str_starts_with($_SERVER['REQUEST_URI'], '/markdown/')) {
        header('X-Robots-Tag: noindex, follow');
    }
    if ($file === 'index.html') header('Link: <https://shesonfirst.com/llms.txt>; rel=describedby');
    fpassthru($stream);
    fclose($stream);
} catch (Throwable $e) {
    http_response_code(503);
    header('Retry-After: 30');
}
