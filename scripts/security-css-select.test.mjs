import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createRequire, findPackageJSON } from 'node:module';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const mobile = createRequire(new URL('../apps/mobile/package.json', import.meta.url));
const svg = createRequire(mobile.resolve('react-native-svg/package.json'));
const selector = createRequire(svg.resolve('css-select'));

// Resolve the import condition from the actual consumer under pnpm isolation.
function importUrl(consumer, name) {
  const url = execFileSync(process.execPath, [
    '--input-type=module', '--eval', 'console.log(import.meta.resolve(process.argv[1]))', name,
  ], { cwd: dirname(consumer), encoding: 'utf8' }).trim();
  return url;
}

for (const condition of ['require', 'import']) {
  const esm = condition === 'import';
  const entry = esm ? importUrl(mobile.resolve('react-native-svg/package.json'), 'css-select') : svg.resolve('css-select');
  const path = esm ? fileURLToPath(entry) : entry;
  const css = esm ? await import(entry) : svg('css-select');
  const handler = esm ? await import(importUrl(path, 'domhandler')) : selector('domhandler');
  const utils = esm ? await import(importUrl(path, 'domutils')) : selector('domutils');

  test('SVG css-select ' + condition + ' keeps patched traversal and upstream tag semantics', () => {
    const manifest = selector('../package.json');
    assert.equal(manifest.version, '5.2.2');
    assert.equal(selector(findPackageJSON('domutils', path)).version, '4.1.2');
    assert.equal(path, resolve(dirname(selector.resolve('../package.json')), manifest.exports[condition]));
    const options = {};
    css.compile('path', options);
    assert.equal(options.adapter.isTag, handler.isTag);
    for (const method of ['findAll', 'findOne', 'existsOne', 'removeSubsets', 'getChildren', 'getSiblings']) {
      assert.equal(typeof utils[method], 'function');
      assert.equal(options.adapter[method], utils[method]);
    }
    for (const tag of ['path', 'style', 'script']) assert.equal(options.adapter.isTag(new handler.Element(tag, {})), true);
    for (const node of [new handler.Text('label'), new handler.Comment('note'), new handler.Document([])]) {
      assert.equal(options.adapter.isTag(node), false);
    }
    const custom = { ...options.adapter };
    const explicit = { adapter: custom };
    css.compile('circle', explicit);
    assert.equal(explicit.adapter, custom);
  });

  const icon = new handler.Element('path', { class: 'icon', fill: 'currentColor' });
  const dot = new handler.Element('circle', {});
  const root = new handler.Element('svg', {}, [icon, dot]);
  icon.parent = root;
  dot.parent = root;
  icon.next = dot;
  dot.prev = icon;
  const query = 'svg > path.icon[fill="currentColor"]';
  const prefix = 'SVG css-select ' + condition + ' default adapter ';
  test(prefix + 'selectAll', () => assert.deepEqual(css.selectAll(query, [root]), [icon]));
  test(prefix + 'selectOne', () => assert.equal(css.selectOne(query, root), icon));
  test(prefix + 'matches', () => assert.equal(css.is(icon, query), true));
  test(prefix + 'adjacent sibling', () => assert.deepEqual(css.selectAll('path + circle', root), [dot]));
  test(prefix + 'child predicate', () => assert.equal(css.selectOne('svg:has(> path.icon)', [root]), root));
}
