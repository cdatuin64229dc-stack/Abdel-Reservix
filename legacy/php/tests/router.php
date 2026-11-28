<?php
$path = rawurldecode(parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH));
if (preg_match('~(?:^|/)(?:backend|tests|\.git|\.env)(?:/|$)|\.(?:sql|md|log|json|sqlite)$~i', $path)) {
    http_response_code(404); exit;
}
if ($path === '/') { readfile(dirname(__DIR__) . '/inventory.html'); return true; }
if ($path === '/assets/video/reservation-walkthrough.webm') {
    $file = dirname(__DIR__) . $path;
    $size = filesize($file);
    $start = 0; $end = $size - 1;
    header('Content-Type: video/webm');
    header('Accept-Ranges: bytes');
    if (isset($_SERVER['HTTP_RANGE'])) {
        if (!preg_match('/^bytes=(\d+)-(\d*)$/', $_SERVER['HTTP_RANGE'], $range)) {
            http_response_code(416); header('Content-Range: bytes */' . $size); exit;
        }
        $start = (int)$range[1];
        $end = $range[2] === '' ? $end : min($end, (int)$range[2]);
        if ($start > $end) {
            http_response_code(416); header('Content-Range: bytes */' . $size); exit;
        }
        http_response_code(206);
        header("Content-Range: bytes $start-$end/$size");
    }
    header('Content-Length: ' . ($end - $start + 1));
    if ($_SERVER['REQUEST_METHOD'] === 'HEAD') exit;
    $stream = fopen($file, 'rb'); fseek($stream, $start);
    $remaining = $end - $start + 1;
    while ($remaining > 0 && !feof($stream)) {
        $chunk = fread($stream, min(65536, $remaining));
        echo $chunk; $remaining -= strlen($chunk);
    }
    fclose($stream); return true;
}
return false;

