import { createReadStream, statSync } from 'node:fs';
import { createServer } from 'node:http';

export interface LoggedRequest {
  method: string;
  range: string | undefined;
  bytes: number;
}

/**
 * Stand-in for GitHub Pages: serves one file from another origin with CORS, ignores ranges on HEAD
 * requests, and logs every request.
 */
export async function startRangeServer(file: string, port: number) {
  const { size } = statSync(file);
  const log: LoggedRequest[] = [];
  const server = createServer((req, res) => {
    const method = req.method ?? '';
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'Range');
    res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges');
    res.setHeader('Accept-Ranges', 'bytes');
    if (method === 'OPTIONS') return res.writeHead(204).end();

    const range = req.headers.range;
    const match = method === 'GET' ? /^bytes=(\d+)-(\d*)$/.exec(range ?? '') : null;
    const start = match ? Number(match[1]) : 0;
    const end = match?.[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
    const bytes = end - start + 1;
    log.push({ method, range, bytes: method === 'HEAD' ? 0 : bytes });

    if (match)
      res.setHeader('Content-Range', `bytes ${String(start)}-${String(end)}/${String(size)}`);
    res.writeHead(match ? 206 : 200, { 'Content-Length': bytes });
    if (method === 'HEAD') return res.end();
    return createReadStream(file, { start, end }).pipe(res);
  });
  await new Promise<void>((resolve) => server.listen(port, resolve));
  return {
    size,
    log,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => {
          resolve();
        });
        server.closeAllConnections();
      }),
  };
}
