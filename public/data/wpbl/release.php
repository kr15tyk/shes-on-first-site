<?php
declare(strict_types=1);
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }

require_once __DIR__.'/pointer.php';

// Each refresh may write only these data files and the built site's public stats pages.
function writeReleaseFile(string $root, string $name, string $content): void {
    $path = "$root/$name";
    if (!is_dir(dirname($path)) && !mkdir(dirname($path), 0755, true)) throw new RuntimeException('Cannot create staging folder');
    if (file_put_contents($path, $content, LOCK_EX) !== strlen($content) || !chmod($path, 0644)) {
        throw new RuntimeException("Cannot stage $name");
    }
}

function switchRelease(string $file, string $target, ?string $old): void {
    $tmp = $file . '.' . bin2hex(random_bytes(6));
    $bytes = json_encode([$target, $old], JSON_THROW_ON_ERROR);
    try {
        if (file_put_contents($tmp, $bytes, LOCK_EX) !== strlen($bytes)
            || readPointer($tmp) !== [$target, $old] || !rename($tmp, $file)) {
            throw new RuntimeException('Release switch failed');
        }
    } finally {
        if (is_file($tmp)) unlink($tmp);
    }
}

// Only remove generated staging directories. Never descend through a link.
function discardRelease(string $dir, string $name): void {
    if (!preg_match('/^wpbl-set-[0-9a-f]{24}$/D', $name)) return;
    $root = "$dir/$name";
    if (is_link($root) || !is_dir($root)) return;
    $files = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($root, FilesystemIterator::SKIP_DOTS),
        RecursiveIteratorIterator::CHILD_FIRST);
    foreach ($files as $file) {
        if ($file->isLink() || !$file->isDir()) unlink($file->getPathname());
        else rmdir($file->getPathname());
    }
    rmdir($root);
}

// Ignore polling timestamps and the digest marker when dating a content change.
function substantiveText(string $md): string {
    return preg_replace('~Last checked [^\\n]+? (?:EST|EDT)\\.|<!-- wpbl-snapshot: [a-f0-9]{64} -->~', '', $md);
}

function installRelease(string $compressed, string $dir): array {
    $json = gzdecode($compressed, 8000000);
    if ($json === false) throw new RuntimeException('Unreadable release');
    $release = json_decode($json, true, 64, JSON_THROW_ON_ERROR);
    $manifest = json_decode(file_get_contents("$dir/routes.json"), true, 16, JSON_THROW_ON_ERROR);
    $version = $manifest['version'];
    if (!preg_match('/^[a-f0-9]{64}$/D', $version) || $version !== ($release['version'] ?? null)) {
        throw new RuntimeException('Frontend mismatch; retain previous release');
    }
    $pages = $release['pages'];
    $routes = $manifest['routes'];
    if (count($routes) !== 67 || array_column($routes, 'path') !== array_keys($pages)) throw new RuntimeException('Incomplete page set');
    $body = $release['snapshot'];
    $digest = hash('sha256', $body);
    if (strlen($body) > 2000000 || $digest !== $release['digest']) throw new RuntimeException('Snapshot mismatch');
    $data = json_decode($body, true, 64, JSON_THROW_ON_ERROR);
    $current = "$dir/current-$version";
    [$active, $previous] = readPointer($current);
    $root = "$dir/$active";
    $old = file_get_contents($active ? "$root/data/wpbl/snapshot.json" : "$dir/snapshot.json");
    checkSnapshot($data, json_decode($old, true, 64, JSON_THROW_ON_ERROR));
    if (!isset($data['periods']['regular'], $data['periods']['postseason'])) throw new RuntimeException('Missing periods');
    foreach (['regular','postseason'] as $period) {
        $group = $data['periods'][$period];
        $expected = array_column(array_filter($data['schedule']['games'], fn($g) =>
            $g['status'] === 'Final' && $g['period'] === $period), 'id');
        $ids = $group['gameIds'];
        sort($expected);
        sort($ids);
        if ($expected !== $ids || $group['players']['throughDate'] !== $group['leaders']['throughDate']) {
            throw new RuntimeException('Inconsistent period coverage');
        }
    }
    $status = ['sha256' => $digest, 'template' => $version, 'pages' => count($routes)];
    $files = ['data/wpbl/snapshot.json' => $body];
    foreach (['players', 'leaders', 'manifest', 'schedule'] as $part) {
        $files["data/wpbl/$part.json"] = json_encode($data[$part], JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    }
    // Use the trusted local sitemap. Never accept new URLs from a data bundle.
    $baseline = dirname($dir, 2);
    $prior = $active ? $root : $baseline;
    $sitemap = file_get_contents("$baseline/sitemap.xml");
    $priorMap = $active && is_file("$root/sitemap.xml") ? file_get_contents("$root/sitemap.xml") : $sitemap;
    $checked = substr($data['manifest']['fetchedAt'], 0, 10);
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/D', $checked)) throw new RuntimeException('Invalid check date');
    foreach ($routes as $route) {
        $page = $pages[$route['path']];
        $main = $page['main'];
        $md = $page['markdown'];
        if (!str_starts_with($main, '<main id="main" data-snapshot="' . $digest . '">') || !str_ends_with($main, '</main>')
            || !str_ends_with($md, "<!-- wpbl-snapshot: $digest -->\n")
            || !str_contains($md, "Source: https://shesonfirst.com" . $route['path'] . "\n")
            || preg_match('/<(script|iframe|object|embed|base|form|style)\b|<[^>]+\son\w+\s*=|javascript\s*:/i', $main)) {
            throw new RuntimeException('Invalid stats content for ' . $route['path']);
        }
        $html = $route['html'];
        if (!preg_match('~^(index|_routes/[0-9]+)\.html$~D', $html) ||
            !preg_match('~^markdown/[a-z0-9/-]+\.md$~D', $route['md'])) throw new RuntimeException('Unexpected page filename');
        $shell = file_get_contents(dirname($dir, 2) . '/' . $html);
        $files[$html] = preg_replace_callback('~<main id="main"[^>]*>.*?</main>~s', fn() => $main, $shell, -1, $count);
        if ($count !== 1) throw new RuntimeException('Invalid local page shell');
        $files[$route['md']] = $md;
        $oldPath = $prior . '/' . $route['md'];
        $changed = is_file($oldPath) && substantiveText(file_get_contents($oldPath)) !== substantiveText($md);
        $entry = '~(<loc>https://shesonfirst[.]com' . preg_quote($route['path'], '~') . '</loc>)<lastmod>([0-9-]{10})</lastmod>~';
        $oldDate = preg_match($entry, $priorMap, $match) ? $match[2] : '';
        $sitemap = preg_replace_callback($entry, fn($m) =>
            $m[1] . '<lastmod>' . max($m[2], $oldDate, $changed ? $checked : '') . '</lastmod>', $sitemap, -1, $hits);
        if ($hits !== 1) throw new RuntimeException('Missing stats sitemap entry');
    }
    if (count($files) !== 139) throw new RuntimeException('Duplicate output filename');
    $files['sitemap.xml'] = $sitemap;
    $files['data/wpbl/routes.json'] = file_get_contents("$dir/routes.json");
    if ($active && $body === $old) {
        $intact = true;
        foreach ($files as $path => $content) {
            if (!is_file("$root/$path") || file_get_contents("$root/$path") !== $content) { $intact = false; break; }
        }
        if ($intact) return $status + ['changed' => false];
    }
    $name = 'wpbl-set-' . bin2hex(random_bytes(12));
    try {
        foreach ($files as $path => $content) writeReleaseFile("$dir/$name", $path, $content);
        foreach ($files as $path => $content) {
            if (file_get_contents("$dir/$name/$path") !== $content) throw new RuntimeException('Staging verification failed');
        }
        switchRelease($current, $name, $active);
    } catch (Throwable $error) {
        discardRelease($dir, $name);
        throw $error;
    }
    if ($previous && $previous !== $active) discardRelease($dir, $previous);
    return $status + ['changed' => true];
}
