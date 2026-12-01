// Boundary checks.
//   AC-005 (V-004): package is framework-free, DOM-free beyond its canvas, ships no assets or Datum content.
//   AC-017 (V-011): lifecycle utilities live once in packages/shared; shared has no rendering code.
//   AC-022 (V-016): MIT licences, ARTWORK.md statements, no Datum brand files or Datum strings.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const fails = { 'AC-005': [], 'AC-017': [], 'AC-022': [] };
const read = (p) => readFileSync(join(root, p), 'utf8');
const walk = (dir) => readdirSync(join(root, dir)).flatMap((n) => (statSync(join(root, dir, n)).isDirectory() ? walk(join(dir, n)) : [join(dir, n)]));
const SLOGANS = [/WHAT ARE YOU MAKING/i, /IDEAS INTO MATTER/i, /LET'S MAKE IT REAL/i];

// ---------------------------------------------------------------- AC-005
const pkgSrc = walk('packages/dot-matrix/src');
for (const file of pkgSrc) {
	const src = read(file);
	for (const [, spec] of src.matchAll(/(?:import|export)\s[^'"]*?from\s+['"]([^'"]+)['"]/g))
		if (!spec.startsWith('.') && spec !== '@fieldcraft-labs/shared') fails['AC-005'].push(`${file} imports ${spec}`);
	for (const call of ['querySelector', 'querySelectorAll', 'getElementById']) if (src.includes(`${call}(`)) fails['AC-005'].push(`${file} calls ${call}`);
	for (const m of src.matchAll(/createElement\(([^)]*)\)/g)) if (m[1].trim() !== "'canvas'") fails['AC-005'].push(`${file} creates ${m[1]}`);
}
const work = mkdtempSync(join(tmpdir(), 'boundary-'));
const packed = JSON.parse(execFileSync('npm', ['pack', '--json', '--dry-run', '--pack-destination', work], { cwd: join(root, 'packages/dot-matrix'), encoding: 'utf8' }))[0];
for (const { path } of packed.files) if (/\.(css|png|webp|jpe?g|svg|gif|woff2?)$/i.test(path)) fails['AC-005'].push(`tarball contains ${path}`);
for (const file of walk('packages/dot-matrix/dist')) {
	const text = read(file);
	if (/datum/i.test(text)) fails['AC-005'].push(`${file} contains "datum"`);
	for (const s of SLOGANS.slice(0, 2)) if (s.test(text)) fails['AC-005'].push(`${file} contains ${s}`);
}

// ---------------------------------------------------------------- AC-017
const sharedSrc = walk('packages/shared/src');
for (const file of sharedSrc) {
	const src = read(file);
	for (const word of ['getContext', 'CanvasRenderingContext2D', 'WebGL']) if (src.includes(word)) fails['AC-017'].push(`${file} has rendering code (${word})`);
}
const sharedAll = sharedSrc.map(read).join('\n');
for (const need of ['requestAnimationFrame', 'IntersectionObserver', 'visibilitychange', 'prefers-reduced-motion']) if (!sharedAll.includes(need)) fails['AC-017'].push(`shared does not implement ${need}`);
const display = pkgSrc.map(read).join('\n');
if (!/import\s*{[^}]*createFrameLoop[^}]*watchLifecycle[^}]*}\s*from\s*'@fieldcraft-labs\/shared'/s.test(display) && !/import\s*{[^}]*watchLifecycle[^}]*createFrameLoop[^}]*}\s*from\s*'@fieldcraft-labs\/shared'/s.test(display))
	fails['AC-017'].push('dot-matrix does not import createFrameLoop and watchLifecycle from shared');
for (const word of ['matchMedia', 'IntersectionObserver(', "'visibilitychange'", 'requestAnimationFrame']) if (display.includes(word)) fails['AC-017'].push(`dot-matrix implements ${word} itself`);

// ---------------------------------------------------------------- AC-022
const MIT = [
	'Permission is hereby granted, free of charge, to any person obtaining a copy',
	'The above copyright notice and this permission notice shall be included in all',
	'THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR',
];
for (const file of ['LICENSE', 'packages/dot-matrix/LICENSE']) {
	const text = read(file);
	if (!/^MIT License\n\nCopyright \(c\) \d{4} Fieldcraft Labs\n/.test(text)) fails['AC-022'].push(`${file}: not "MIT License" naming Fieldcraft Labs`);
	for (const line of MIT) if (!text.includes(line)) fails['AC-022'].push(`${file}: missing MIT text "${line.slice(0, 40)}…"`);
}
const artwork = read('ARTWORK.md');
if (!/includes no Datum Works or third-party brand artwork/.test(artwork)) fails['AC-022'].push('ARTWORK.md: no statement that the repository includes no Datum or third-party brand artwork');
if (!/casings are original to this repository[\s\S]*same licence/.test(artwork)) fails['AC-022'].push('ARTWORK.md: no statement that example casings are original under the same licence');
if (!/packages ship no artwork/.test(artwork)) fails['AC-022'].push('ARTWORK.md: no statement that the packages ship no artwork');

const tracked = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean);
const brand = new Set(JSON.parse(read('checks/datum-brand-hashes.json')).sha256);
for (const file of tracked) {
	let buf;
	try {
		buf = readFileSync(join(root, file));
	} catch {
		continue; // deleted in the working tree
	}
	if (brand.has(createHash('sha256').update(buf).digest('hex'))) fails['AC-022'].push(`${file} is a Datum brand file`);
	const text = buf.toString('utf8');
	if (/^(packages|playground)\//.test(file) && /datum/i.test(text)) fails['AC-022'].push(`${file} contains "datum"`);
	if (!/^(delivery|checks)\//.test(file)) for (const s of SLOGANS) if (s.test(text)) fails['AC-022'].push(`${file} contains a Datum slogan (${s.source})`);
}

let failed = false;
for (const [ac, list] of Object.entries(fails)) {
	if (list.length) {
		failed = true;
		console.error(`${ac} FAIL\n- ${list.join('\n- ')}`);
	} else console.log(`${ac} PASS`);
}
console.log(`checked ${pkgSrc.length} package sources, ${sharedSrc.length} shared sources, ${tracked.length} tracked files against ${brand.size} brand hashes`);
process.exit(failed ? 1 : 0);
