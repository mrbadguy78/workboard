// Runs exactly one Vitest file. The Vitest CLI treats a path argument as a
// substring filter, so `a.test.ts` would also run `a.test.tsx`; setting
// `include` to the one file avoids that. Used by .agentic-kit/policy.json.
import { statSync } from 'node:fs';
import { startVitest } from 'vitest/node';

const [file, ...rest] = process.argv.slice(2);

if (rest.length > 0 || !/^assets\/[A-Za-z0-9_\/.-]+\.test\.tsx?$/.test(file ?? '') || !statSync(file).isFile()) {
  console.error('usage: node scripts/vitest-one.mjs assets/<path>.test.ts(x)');
  process.exit(2);
}

const vitest = await startVitest('test', [], { watch: false, include: [file] });
await vitest.close();
