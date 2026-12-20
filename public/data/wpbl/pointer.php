<?php
declare(strict_types=1);

// A reader sees one whole pointer even while the CLI swaps generations.
function readPointer(string $file): array {
    if (!file_exists($file)) return [null, null];
    $value = json_decode(file_get_contents($file), true, 4, JSON_THROW_ON_ERROR);
    if (!is_array($value) || array_keys($value) !== [0,1]) throw new RuntimeException('Invalid release pointer');
    foreach ($value as $i => $name) {
        if ($i === 1 && $name === null) continue;
        if (!is_string($name) || !preg_match('/^wpbl-set-[a-f0-9]{24}$/D', $name)) {
            throw new RuntimeException('Invalid release name');
        }
    }
    return $value;
}
