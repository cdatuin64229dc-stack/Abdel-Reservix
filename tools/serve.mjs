// Dependency-free local server for this static frontend. PHP/XAMPP is not needed.
import http from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('../', import.meta.url));
const types = { '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpeg': 'image/jpeg', '.woff2': 'font/woff2', '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.jpg': 'image/jpeg', '.png': 'image/png', '.webm': 'video/webm', '.vtt': 'text/vtt; charset=utf-8' };
export function createStoreServer() {
    return http.createServer(async (request, response) => {
        try {
            if (!['GET', 'HEAD'].includes(request.method)) { response.writeHead(405).end(); return; }
            let pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
            if (pathname === '/') pathname = '/Abdel.html';
            const filename = path.resolve(root, '.' + pathname);
            const inAssets = filename.startsWith(path.join(root, 'assets') + path.sep);
            if (!(['Abdel.html', 'inventory.html', 'inventory-original.html', 'admin.html'].some(page => filename === path.join(root, page)) || inAssets) || !types[path.extname(filename)]) { response.writeHead(404).end(); return; }
            const info = await stat(filename);
            if (!info.isFile()) { response.writeHead(404).end(); return; }
            const headers = { 'Content-Type': types[path.extname(filename)], 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Accept-Ranges': 'bytes' };
            let start = 0, end = info.size - 1, status = 200;
            if (request.headers.range) {
                const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range);
                if (!range) { response.writeHead(416, { 'Content-Range': 'bytes */' + info.size }).end(); return; }
                start = Number(range[1]); end = range[2] ? Math.min(end, Number(range[2])) : end;
                if (!Number.isSafeInteger(start) || start > end) { response.writeHead(416, { 'Content-Range': 'bytes */' + info.size }).end(); return; }
                status = 206; headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + info.size;
            }
            headers['Content-Length'] = end - start + 1;
            response.writeHead(status, headers);
            if (request.method === 'HEAD') response.end();
            else createReadStream(filename, { start, end }).on('error', () => response.destroy()).pipe(response);
        } catch { if (!response.headersSent) response.writeHead(404).end(); else response.destroy(); }
    });
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const port = Number(process.env.PORT || 5500);
    createStoreServer().listen(port, '127.0.0.1', () => console.log('Open http://127.0.0.1:' + port + '/Abdel.html'));
}
