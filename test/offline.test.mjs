import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { offlinePage } from '../scripts/offline.mjs';

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'helios-offline-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const put = (name, text) => writeFileSync(join(dir, name), text);
  put('index.html', '<!doctype html><link rel="icon" href="data:image/svg+xml,ok">\n' +
    '<link rel="stylesheet" href="./style.css">\n<script type="module" src="./app.mjs"></script>');
  put('style.css', '.map{background:url("data:image/svg+xml,ok")}');
  return { dir, put };
}

test('the portable page preserves scopes, shared imports, aliases and HTML escapes', t => {
  const { dir, put } = fixture(t);
  put('common.mjs', [
    'const hidden = 10;',
    'globalThis.runs = (globalThis.runs || 0) + 1;',
    'export const suffix = "$& </script>";',
    'export class Counter { read() { return hidden; } }'
  ].join('\n'));
  put('worker.mjs', [
    'import { Counter as Local } from "./common.mjs";',
    'const hidden = 7;',
    'export function sum() { return new Local().read() + hidden; }',
    'export {hidden as value};'
  ].join('\n'));
  put('app.mjs', [
    'import {sum as result,\n value,} from "./worker.mjs"',
    'import {suffix} from "./common.mjs";',
    'console.log(result(), value, globalThis.runs, suffix);'
  ].join('\n'));
  const page = offlinePage(dir);
  assert.equal(page.match(/<\/script>/gi).length, 1);
  assert.match(page, /rel="icon" href="data:/);
  assert.match(page, /<style>\s*\.map/);
  assert.doesNotMatch(page, /app\.mjs|style\.css|common\.mjs|worker\.mjs/);
  const script = /<script type="module">([\s\S]+)<\/script>/.exec(page)[1];
  const result = spawnSync(process.execPath, ['--input-type=module'], {
    input: script, encoding: 'utf8', windowsHide: true
  });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim(), '17 7 1 $& </script>');
});

test('the offline build rejects unresolved dependencies, cycles and external CSS', t => {
  const { dir, put } = fixture(t);
  put('app.mjs', 'import {x} from "./a.mjs";');
  put('a.mjs', 'export const y = 1;');
  assert.throws(() => offlinePage(dir), /Missing export x/);
  put('a.mjs', 'import {x} from "./app.mjs";');
  assert.throws(() => offlinePage(dir), /Circular import/);
  put('app.mjs', 'import {x} from "other";');
  assert.throws(() => offlinePage(dir), /relative import/);
  put('style.css', '.map{background:url("./map.png")}');
  assert.throws(() => offlinePage(dir), /inline resources/);
});
