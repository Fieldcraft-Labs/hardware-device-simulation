// FR-003: AC-004 (V-003). Every export in dist/index.d.ts is documented in the README's API section,
// and the README's first ts block type-checks against the built package.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, symlinkSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import ts from 'typescript';

const root = resolve(import.meta.dirname, '..');
const pkgDir = join(root, 'packages/dot-matrix');
const dts = join(pkgDir, 'dist/index.d.ts');
const program = ts.createProgram([dts], { noEmit: true });
const checker = program.getTypeChecker();
const sf = program.getSourceFile(dts);
const exports = checker.getExportsOfModule(checker.getSymbolAtLocation(sf)).map((s) => s.getName()).sort();

const readme = readFileSync(join(pkgDir, 'README.md'), 'utf8');
const api = readme.slice(readme.indexOf('## API'), readme.indexOf('## Licence'));
const missing = exports.filter((name) => !new RegExp('`[^`]*\\b' + name + '\\b[^`]*`').test(api));
const fail = [];
if (!api.length) fail.push('README has no ## API section');
if (missing.length) fail.push(`undocumented exports: ${missing.join(', ')}`);

// Quick start: extract the first ```ts block and type-check it against the built package.
const block = /```ts\n([\s\S]*?)```/.exec(readme)?.[1];
if (!block) fail.push('README has no ts code block');
else {
	const dir = mkdtempSync(join(tmpdir(), 'dot-matrix-readme-'));
	mkdirSync(join(dir, 'node_modules/@fieldcraft-labs'), { recursive: true });
	symlinkSync(pkgDir, join(dir, 'node_modules/@fieldcraft-labs/dot-matrix'));
	writeFileSync(join(dir, 'quickstart.ts'), block + '\nexport {};\n');
	writeFileSync(join(dir, 'tsconfig.json'), JSON.stringify({ compilerOptions: { strict: true, noEmit: true, target: 'ES2022', module: 'ESNext', moduleResolution: 'Bundler', lib: ['ES2023', 'DOM'] }, files: ['quickstart.ts'] }));
	try {
		execFileSync(join(root, 'node_modules/.bin/tsc'), ['-p', join(dir, 'tsconfig.json')], { encoding: 'utf8', stdio: 'pipe' });
	} catch (e) {
		fail.push(`quick start does not type-check:\n${e.stdout}`);
	}
}

console.log(`${exports.length} exports: ${exports.join(', ')}`);
if (fail.length) {
	console.error('AC-004 FAIL\n- ' + fail.join('\n- '));
	process.exit(1);
}
console.log('AC-004 PASS: every export documented; quick start type-checks');
