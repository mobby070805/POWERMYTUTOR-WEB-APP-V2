// Next's standalone bundle leaves out static assets; copy them in so the server can serve them.
import { cpSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const dist = process.env.NEXT_DIST_DIR || '.next';
const out = join(dist, 'standalone');
if (!existsSync(out)) {
  console.error(`No ${out} folder — is output: 'standalone' set in next.config.mjs?`);
  process.exit(1);
}
cpSync(join(dist, 'static'), join(out, dist, 'static'), { recursive: true });
if (existsSync('public')) cpSync('public', join(out, 'public'), { recursive: true });
console.log(`Standalone bundle ready in ${out}`);
