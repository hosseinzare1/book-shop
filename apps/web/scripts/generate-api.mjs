// Generates src/lib/api/generated/<service>.ts from docs/api/openapi/<service>.yaml.
// Run it after a spec changes:  pnpm --filter web api:generate
import { mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const web = path.join(import.meta.dirname, '..');
const specs = path.join(web, '../../docs/api/openapi');
const out = path.join(web, 'src/lib/api/generated');
mkdirSync(out, { recursive: true });

for (const service of ['user', 'product', 'order', 'payment', 'notification']) {
  const { status } = spawnSync(
    'openapi-typescript',
    [path.join(specs, `${service}.yaml`), '--output', path.join(out, `${service}.ts`)],
    { stdio: 'inherit', cwd: web, shell: process.platform === 'win32' },
  );
  if (status !== 0) process.exit(status ?? 1);
}
