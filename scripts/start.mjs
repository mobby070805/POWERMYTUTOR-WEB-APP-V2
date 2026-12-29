// Production start for Railway: runs the standalone server on Railway's PORT, reachable from outside the container.
import { pathToFileURL } from 'node:url';
import { join, resolve } from 'node:path';

// Containers set HOSTNAME to their own name; the server must listen on every interface or Railway's proxy can't reach it.
process.env.HOSTNAME = process.env.LISTEN_HOST || '0.0.0.0';
process.env.PORT = process.env.PORT || '3000';
process.env.NODE_ENV = 'production';

const dist = process.env.NEXT_DIST_DIR || '.next';
await import(pathToFileURL(resolve(join(dist, 'standalone', 'server.js'))).href);
