// FR-001: AC-001 (V-001). Pack the package, install the tarball into an empty project,
// type-check and bundle a consumer.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const pkgDir = join(root, 'packages/dot-matrix');
const fail = [];
const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

const work = mkdtempSync(join(tmpdir(), 'dot-matrix-pack-'));
const packed = JSON.parse(run('npm', ['pack', '--json', '--pack-destination', work], pkgDir))[0];
const files = packed.files.map((f) => f.path).sort();
console.log(`tarball ${packed.filename}: ${files.join(', ')}`);
for (const f of files) if (!['package.json', 'README.md', 'LICENSE'].includes(f) && !f.startsWith('dist/')) fail.push(`unexpected file in tarball: ${f}`);
for (const f of ['package.json', 'README.md', 'LICENSE', 'dist/index.js', 'dist/index.d.ts']) if (!files.includes(f)) fail.push(`missing from tarball: ${f}`);

const manifest = JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf8'));
if (manifest.name !== '@fieldcraft-labs/dot-matrix') fail.push(`name is ${manifest.name}`);
if (manifest.version !== '0.1.0') fail.push(`version is ${manifest.version}`);
if (manifest.private) fail.push('package is private');
for (const k of ['dependencies', 'peerDependencies']) if (manifest[k] && Object.keys(manifest[k]).length) fail.push(`${k}: ${Object.keys(manifest[k]).join(', ')}`);

// Consumer project.
const consumer = join(work, 'consumer');
run('mkdir', ['-p', consumer]);
writeFileSync(join(consumer, 'package.json'), JSON.stringify({ name: 'consumer', private: true, type: 'module' }));
run('npm', ['install', '--no-audit', '--no-fund', join(work, packed.filename), `typescript@${JSON.parse(readFileSync(join(root, 'node_modules/typescript/package.json'), 'utf8')).version}`, 'esbuild@0.28.2'], consumer);
writeFileSync(
	join(consumer, 'consumer.ts'),
	`import { createDotMatrix, PRESETS, type DotMatrixPreset } from '@fieldcraft-labs/dot-matrix';
const canvas = document.createElement('canvas');
const display = createDotMatrix(canvas, { messages: ['HELLO'], preset: 'amber' });
const preset: DotMatrixPreset = PRESETS.red;
display.loadPreset(preset);
display.destroy();
`
);
writeFileSync(join(consumer, 'tsconfig.json'), JSON.stringify({ compilerOptions: { strict: true, noEmit: true, target: 'ES2022', module: 'ESNext', moduleResolution: 'Bundler', lib: ['ES2023', 'DOM'], skipLibCheck: false }, files: ['consumer.ts'] }));
try {
	run('npx', ['tsc', '-p', 'tsconfig.json'], consumer);
} catch (e) {
	fail.push(`consumer tsc --strict failed:\n${e.stdout}${e.stderr}`);
}
try {
	const meta = run('npx', ['esbuild', 'consumer.ts', '--bundle', '--format=esm', '--metafile=meta.json', '--outfile=out.js', '--log-level=warning'], consumer);
	const inputs = Object.keys(JSON.parse(readFileSync(join(consumer, 'meta.json'), 'utf8')).inputs);
	if (inputs.some((i) => i.includes('@fieldcraft-labs/shared'))) fail.push('bundle resolves @fieldcraft-labs/shared');
	if (/@fieldcraft-labs\/shared/.test(readFileSync(join(consumer, 'node_modules/@fieldcraft-labs/dot-matrix/dist/index.js'), 'utf8'))) fail.push('dist imports @fieldcraft-labs/shared');
	console.log(`esbuild bundled ${inputs.length} inputs${meta ? `: ${meta}` : ''}`);
} catch (e) {
	fail.push(`consumer esbuild failed:\n${e.stdout}${e.stderr}`);
}

if (fail.length) {
	console.error('AC-001 FAIL\n- ' + fail.join('\n- '));
	process.exit(1);
}
console.log('AC-001 PASS: tarball contents, manifest, strict type-check and bundle');
