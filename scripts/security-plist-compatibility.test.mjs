import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';

const mobile = createRequire(new URL('../apps/mobile/package.json', import.meta.url));
const child = (parent, name) => createRequire(parent.resolve(name + '/package.json'));

// Both Expo plugin generations use xcode's synchronous .xccurrentversion reader.
// Include two models so a fallback to the first model cannot pass unnoticed.
const projectFile = `// !$*UTF8*$!
{
  objects = {
    /* Begin PBXBuildFile section */
    /* End PBXBuildFile section */
    /* Begin PBXFileReference section */
    /* End PBXFileReference section */
    /* Begin PBXGroup section */
    A00000000000000000000001 /* Resources */ = { isa = PBXGroup; children = (); name = Resources; };
    /* End PBXGroup section */
    /* Begin PBXSourcesBuildPhase section */
    A00000000000000000000002 /* Sources */ = { isa = PBXSourcesBuildPhase; files = (); };
    /* End PBXSourcesBuildPhase section */
  };
}
`;

for (const [name, consumer] of [
  ['Expo', child(mobile, 'expo')],
  ['Expo Router', child(child(mobile, 'expo-router'), 'expo-constants')],
]) {
  test(`${name} reads the selected Xcode model through simple-plist and plist 5`, t => {
    const plugins = child(child(consumer, '@expo/config'), '@expo/config-plugins');
    const xcode = child(plugins, 'xcode');
    const simple = child(xcode, 'simple-plist');
    // plist 5 exports its ESM entry point but not its package.json.
    const manifest = join(dirname(simple.resolve('plist')), '../package.json');
    assert.equal(JSON.parse(readFileSync(manifest, 'utf8')).version, '5.2.2');

    // Exercise plist's own binary codec as well as the wrapper's separate path.
    const codec = simple('plist');
    const info = { CFBundleDisplayName: 'Séjour & Home', flags: [true, false], version: 2 };
    assert.deepEqual(codec.parse(codec.build(info)), info);
    assert.deepEqual(codec.parseBinary(codec.buildBinary(info)), info);

    const root = mkdtempSync(join(tmpdir(), 'pachi-plist-'));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const project = join(root, 'ios', 'Sample.xcodeproj');
    mkdirSync(project, { recursive: true });
    writeFileSync(join(project, 'project.pbxproj'), projectFile);
    const models = join(root, 'ios', 'Sample.xcdatamodeld');
    for (const file of ['First.xcdatamodel', 'Second.xcdatamodel']) {
      mkdirSync(join(models, file), { recursive: true });
    }
    const current = join(models, '.xccurrentversion');
    const selection = { _XCCurrentVersionName: 'Second.xcdatamodel' };
    const plist = xcode('simple-plist');
    plist.writeFileSync(current, selection);
    assert.match(readFileSync(current, 'utf8'), /<key>_XCCurrentVersionName<\/key>/);
    const pbx = plugins('./').IOSConfig.XcodeUtils.getPbxproj(root);
    const model = pbx.addDataModelDocument(models);
    assert.equal(model.currentModel.basename, selection._XCCurrentVersionName);
    assert.notEqual(model.currentModel, model.models[0]);

    // Binary I/O stays on simple-plist's separate bplist dependencies.
    plist.writeBinaryFileSync(current, selection);
    assert.deepEqual(plist.readFileSync(current), selection);
  });
}
