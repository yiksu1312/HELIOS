/**
 * Build the portable edition from the same files served by the site.
 * Usage (from the project root): node scripts/offline.mjs ../HELIOS.html
 *
 * Deliberately limited to this app's module style: acyclic named imports,
 * one top-level declaration per export or an explicit export list, immutable
 * bindings. This is not a general-purpose ECMAScript parser.
 */
import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, extname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const here = dirname(fileURLToPath(import.meta.url));
const inside = (root, path) => {
  const rel = relative(root, path);
  return !isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + sep);
};
const read = path => readFileSync(path, 'utf8').replace(/^\uFEFF/, '');

// Both import and export lists can contain aliases and trailing commas.
function names(list) {
  return list.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '')
    .split(',').map(s => s.trim()).filter(Boolean).map(item => {
      const match = /^([$\w]+)(?:\s+as\s+([$\w]+))?$/.exec(item);
      if (!match) throw Error('Unsupported named binding: ' + item);
      return [match[1], match[2] || match[1]];
    });
}

function bundle(root, entry) {
  const seen = new Map(), stack = new Set(), chunks = [];
  function visit(file) {
    if (stack.has(file)) throw Error('Circular import at ' + relative(root, file));
    if (seen.has(file)) return seen.get(file);
    stack.add(file);
    const bindings = [], exports = new Map();
    const code = read(file)
      .replace(/^[ \t]*import\s*\{([^}]*)\}\s*from\s*(['"])([^'"]+)\2[ \t]*;?/gm,
        (_, list, quote, specifier) => {
          if (!/^\.\.?\//.test(specifier)) throw Error('Expected a relative import: ' + specifier);
          const dep = realpathSync(resolve(dirname(file), specifier));
          if (!inside(root, dep)) throw Error('Import outside dist: ' + specifier);
          const mod = visit(dep);
          const pairs = names(list).map(([source, local]) => {
            if (!mod.exports.has(source)) throw Error('Missing export ' + source + ' in ' + specifier);
            return source + ': ' + local;
          });
          bindings.push('const {' + pairs.join(', ') + '} = ' + mod.id + ';');
          return '';
        })
      .replace(/^[ \t]*export\s*\{([^}]*)\}[ \t]*;?/gm, (_, list) => {
        for (const [local, name] of names(list)) exports.set(name, local);
        return '';
      })
      .replace(/^([ \t]*)export\s+((?:async\s+)?function\s*\*?|class|const|let|var)\s+([$\w]+)/gm,
        (_, indent, type, name) => {
          exports.set(name, name);
          return indent + type + ' ' + name;
        });
    if (/^[ \t]*(?:export\b|import\s*[{'*"(\w])/m.test(code)) {
      throw Error('Unsupported import or export in ' + relative(root, file));
    }
    const id = '__heliosModule' + seen.size;
    const fields = Array.from(exports, ([name, local]) => name + ': ' + local);
    chunks.push('const ' + id + ' = (() => {', ...bindings, code,
      '\nreturn {' + fields.join(', ') + '};', '})();');
    stack.delete(file);
    seen.set(file, { id, exports });
    return seen.get(file);
  }
  visit(entry);
  const js = chunks.join('\n').replace(/<\/script/gi, s => '<\\/' + s.slice(2));
  // Syntax check only. Do not execute the application during packaging.
  const check = spawnSync(process.execPath, ['--check', '--input-type=module'], {
    input: js, encoding: 'utf8', windowsHide: true
  });
  if (check.error) throw check.error;
  if (check.status !== 0) throw Error('Invalid offline script: ' + check.stderr.slice(0, 500));
  return js;
}

export function offlinePage(directory = resolve(here, '../dist')) {
  const root = realpathSync(directory);
  const html = read(resolve(root, 'index.html'));
  const cssTag = /<link\s+rel=["']stylesheet["']\s+href=["'](?:\.\/)?style\.css["']\s*\/?>/i;
  const jsTag = /<script\s+type=["']module["']\s+src=["'](?:\.\/)?app\.mjs["']\s*>\s*<\/script>/i;
  if (!cssTag.test(html) || !jsTag.test(html)) throw Error('Expected style.css and app.mjs in index.html');
  const css = read(resolve(root, 'style.css'));
  if (/<\/style|@import\b|url\(\s*['"]?(?!['"\s])(?!(?:data:|#))/i.test(css)) {
    throw Error('Offline CSS must use only inline resources');
  }
  const js = bundle(root, resolve(root, 'app.mjs'));
  // Function replacements keep literal $ sequences in the sources intact.
  return html.replace(cssTag, () => '<style>\n' + css + '\n</style>')
    .replace(jsTag, () => '<script type="module">\n' + js + '\n</script>');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const out = resolve(process.argv[2] || 'HELIOS.html');
    if (extname(out).toLowerCase() !== '.html' || inside(resolve(here, '../dist'), out)) {
      throw Error('Choose an .html destination outside dist');
    }
    const html = offlinePage();
    writeFileSync(out, html, 'utf8');
    console.log(out + ' (' + Buffer.byteLength(html) + ' bytes)');
  } catch (error) {
    console.error('Offline build failed: ' + error.message);
    process.exitCode = 1;
  }
}
