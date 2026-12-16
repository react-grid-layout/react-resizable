#!/usr/bin/env node
// Build-artifact smoke test.
//
// Runs after `yarn build`. Verifies that:
//   1. The package's CJS root entry (`index.js`) can be required.
//   2. The public surface (`Resizable`, `ResizableBox`) is present and constructible.
//   3. Bundled type declarations (`build/*.d.ts`) exist and re-export the public surface.
//   4. The default `require('react-resizable')()` legacy guard throws as documented.
//
// This file is intentionally plain CJS so it runs against the published shape
// (the same shape a consumer would `require()`), not the TS source.

'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const pkgRoot = path.resolve(__dirname, '..', '..');
const pkg = require(path.join(pkgRoot, 'package.json'));

console.log(`smoke-test: react-resizable@${pkg.version}`);

// 1. Root CJS entry resolves.
const entry = path.join(pkgRoot, pkg.main);
assert.ok(fs.existsSync(entry), `package.json#main resolves: ${entry}`);

const lib = require(entry);
assert.equal(typeof lib, 'function', 'root export is the legacy guard function');

// 2. Named exports present and look like React class components.
assert.ok(lib.Resizable, 'Resizable is exported');
assert.ok(lib.ResizableBox, 'ResizableBox is exported');
assert.equal(typeof lib.Resizable, 'function', 'Resizable is a constructor');
assert.equal(typeof lib.ResizableBox, 'function', 'ResizableBox is a constructor');
assert.equal(lib.Resizable.name, 'Resizable', 'Resizable class name preserved');
assert.equal(lib.ResizableBox.name, 'ResizableBox', 'ResizableBox class name preserved');
assert.ok(lib.Resizable.defaultProps, 'Resizable.defaultProps is set');
assert.equal(lib.Resizable.defaultProps.axis, 'both', 'Resizable.defaultProps.axis === both');
assert.deepEqual(
  lib.Resizable.defaultProps.resizeHandles,
  ['se'],
  'Resizable.defaultProps.resizeHandles === ["se"]',
);
assert.equal(pkg.dependencies['prop-types'], undefined, 'prop-types runtime dependency removed');

// 3. Type declarations exist.
const typesEntry = path.resolve(pkgRoot, pkg.types);
assert.ok(fs.existsSync(typesEntry), `package.json#types resolves: ${typesEntry}`);
const typesSource = fs.readFileSync(typesEntry, 'utf8');
for (const sym of ['Resizable', 'ResizableBox', 'ResizeCallbackData', 'ResizeHandleAxis']) {
  assert.match(typesSource, new RegExp(`\\b${sym}\\b`), `${sym} present in ${pkg.types}`);
}
for (const f of ['Resizable.d.ts', 'ResizableBox.d.ts', 'propTypes.d.ts']) {
  const p = path.join(pkgRoot, 'build', f);
  assert.ok(fs.existsSync(p), `bundled declaration exists: build/${f}`);
}

// 4. Calling the root export throws the legacy guard error.
assert.throws(
  () => lib(),
  /Don't instantiate Resizable directly/,
  'legacy require() guard throws',
);

// 5. The `files` whitelist in package.json must include `build/` and `css/`.
assert.ok(Array.isArray(pkg.files), 'package.json#files is an array');
assert.ok(pkg.files.includes('build/'), 'package.json#files contains build/');
assert.ok(pkg.files.includes('css/'), 'package.json#files contains css/');

// 6. CSS is present.
assert.ok(
  fs.existsSync(path.join(pkgRoot, 'css', 'styles.css')),
  'css/styles.css is present',
);

// 7. Strict TypeScript consumer check against built declarations.
const cp = require('node:child_process');
const os = require('node:os');
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'react-resizable-types-'));
try {
  const entry = path.join(pkgRoot, 'build', 'index').replace(/\\/g, '/');
  fs.writeFileSync(path.join(tmpDir, 'consumer.tsx'), `
import * as React from 'react';
import {Resizable, ResizableBox} from '${entry}';

const ok1 = <Resizable width={100} height={100}><div /></Resizable>;
const ok2 = <ResizableBox width={100} height={100} />;
type ReqChildren = React.ComponentProps<typeof Resizable>['children'];
const checkReq: ReqChildren = <div />;

// @ts-expect-error excess prop must be rejected
const bad1 = <Resizable width={1} height={1} bogus="x"><div /></Resizable>;
// @ts-expect-error missing children must be rejected
const bad2 = <Resizable width={1} height={1} />;
// @ts-expect-error text children must be rejected
const bad3 = <Resizable width={1} height={1}>{'text'}</Resizable>;
// @ts-expect-error React.ComponentProps<typeof Resizable> requires children
const bad4: ReqChildren = undefined;

void [ok1, ok2, checkReq, bad1, bad2, bad3, bad4];
`);
  fs.writeFileSync(path.join(tmpDir, 'tsconfig.json'), JSON.stringify({
    compilerOptions: {
      target: 'ES2020',
      module: 'ESNext',
      moduleResolution: 'node',
      jsx: 'react',
      strict: true,
      noEmit: true,
      skipLibCheck: true,
      typeRoots: [path.join(pkgRoot, 'node_modules', '@types')],
      paths: {
        react: [path.join(pkgRoot, 'node_modules', '@types', 'react')],
        'react-draggable': [path.join(pkgRoot, 'node_modules', 'react-draggable')],
      },
    },
    files: ['consumer.tsx'],
  }));
  const tscBin = path.join(pkgRoot, 'node_modules', '.bin', 'tsc');
  const res = cp.spawnSync(tscBin, ['-p', path.join(tmpDir, 'tsconfig.json')], {encoding: 'utf8'});
  assert.equal(res.status, 0, `strict consumer typecheck failed:\n${res.stdout}\n${res.stderr}`);
} finally {
  fs.rmSync(tmpDir, {recursive: true, force: true});
}

console.log('smoke-test: OK');
