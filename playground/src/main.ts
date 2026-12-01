/**
 * Playground: live controls for every setting, message editing, and preset
 * save, export and import. Uses only the package's public API.
 */
import {
	DotMatrixError,
	PRESETS,
	PRESET_NAMES,
	SETTING_BOUNDS,
	SETTING_KEYS,
	createDotMatrix,
	type DotMatrixPreset,
	type DotMatrixSettings,
	type DotMessage,
	type NumericSetting,
	type PresetName,
} from '@fieldcraft-labs/dot-matrix';

const DEFAULT_MESSAGES: DotMessage[] = ['DOT MATRIX', 'FIXED EMITTERS', ['TYPE YOUR', 'OWN TEXT']];
const STORE_KEY = 'dot-matrix-playground:presets';

const STEPS: Record<NumericSetting, number> = {
	brightness: 0.01,
	flicker: 0.01,
	aberration: 0.1,
	glowStrength: 0.1,
	pixelVariation: 0.01,
	holdMs: 100,
	transitionMs: 50,
	scrambleMs: 5,
	trail: 0.01,
	maxFps: 1,
};
const LABELS: Record<keyof DotMatrixSettings, string> = {
	color: 'Dot colour',
	glow: 'Glow colour',
	brightness: 'Brightness',
	flicker: 'Flicker',
	aberration: 'Colour fringe (px)',
	glowStrength: 'Glow strength',
	pixelVariation: 'Dot variation',
	holdMs: 'Hold (ms)',
	transitionMs: 'Transition (ms)',
	scrambleMs: 'Scramble step (ms)',
	trail: 'Afterglow',
	maxFps: 'Frame cap (fps)',
};

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('display');
const messagesInput = $<HTMLTextAreaElement>('messages');
const messageError = $('message-error');
const presetSelect = $<HTMLSelectElement>('preset-select');
const presetStatus = $('preset-status');
const presetError = $('preset-error');
const toggle = $<HTMLButtonElement>('toggle');

const display = createDotMatrix(canvas, { messages: DEFAULT_MESSAGES, preset: 'mint' });
(window as unknown as { playground: unknown }).playground = { display };

// ------------------------------------------------------------ messages

const toText = (messages: DotMessage[]) => messages.map((m) => (typeof m === 'string' ? m : m.join(' / '))).join('\n');
const fromText = (text: string): DotMessage[] =>
	text
		.split('\n')
		.map((line) => line.trim())
		.filter(Boolean)
		.map((line) => {
			const parts = line.split('/').map((p) => p.trim());
			return parts.length === 1 ? parts[0]! : parts;
		});

function announce() {
	$('display-text').textContent = display.getMessages().map((m) => (typeof m === 'string' ? m : m.join(' '))).join('. ');
}

messagesInput.value = toText(DEFAULT_MESSAGES);
messagesInput.addEventListener('input', () => {
	try {
		display.load(fromText(messagesInput.value));
		messageError.textContent = '';
		messagesInput.removeAttribute('aria-invalid');
		announce();
	} catch (error) {
		if (!(error instanceof DotMatrixError)) throw error;
		messageError.textContent = error.message;
		messagesInput.setAttribute('aria-invalid', 'true');
	}
});

// ------------------------------------------------------------ settings

const settingsRoot = $('settings');
const controls = new Map<keyof DotMatrixSettings, { input: HTMLInputElement; output?: HTMLOutputElement; swatch?: HTMLInputElement }>();
for (const key of SETTING_KEYS) {
	const row = document.createElement('div');
	row.className = 'setting';
	const id = `setting-${key}`;
	const label = document.createElement('label');
	label.htmlFor = id;
	label.textContent = LABELS[key];
	const input = document.createElement('input');
	input.id = id;
	input.name = key;
	row.append(label, input);
	if (key === 'color' || key === 'glow') {
		// A hex field is the control (keyboard-operable, labelled); the swatch is a mouse shortcut to the same value.
		input.type = 'text';
		input.className = 'hex';
		input.spellcheck = false;
		input.autocomplete = 'off';
		input.pattern = '#[0-9a-fA-F]{6}';
		const swatch = document.createElement('input');
		swatch.type = 'color';
		swatch.tabIndex = -1;
		swatch.setAttribute('aria-hidden', 'true');
		swatch.addEventListener('input', () => {
			input.value = swatch.value.toUpperCase();
			input.dispatchEvent(new Event('input'));
		});
		row.append(swatch);
		controls.set(key, { input, swatch });
	} else {
		const [min, max] = SETTING_BOUNDS[key];
		input.type = 'range';
		input.min = String(min);
		input.max = String(max);
		input.step = String(STEPS[key]);
		const output = document.createElement('output');
		output.htmlFor.add(id);
		row.append(output);
		controls.set(key, { input, output });
	}
	input.addEventListener('input', () => {
		if (input.classList.contains('hex')) {
			// Apply only complete colours; keep typing otherwise.
			if (!/^#[0-9a-f]{6}$/i.test(input.value)) return;
			display.update({ [key]: input.value.toUpperCase() } as Partial<DotMatrixSettings>);
		} else display.update({ [key]: Number(input.value) } as Partial<DotMatrixSettings>);
		syncControls(input);
	});
	settingsRoot.append(row);
}

/** Reflect the display's settings in the controls, leaving the one being edited alone. */
function syncControls(editing?: HTMLInputElement) {
	const s = display.getSettings();
	for (const [key, { input, output, swatch }] of controls) {
		const v = s[key];
		if (input !== editing) input.value = String(v);
		if (swatch) swatch.value = String(v).toLowerCase();
		if (output) output.value = String(v);
	}
}

// ------------------------------------------------------------ transport

const syncToggle = () => (toggle.textContent = display.paused ? 'Play' : 'Pause');
toggle.addEventListener('click', () => {
	if (display.paused) display.play();
	else display.pause();
	syncToggle();
});
$('replay').addEventListener('click', () => {
	display.replay();
	syncToggle();
});

// ------------------------------------------------------------ presets

function readStore(): Record<string, DotMatrixPreset> {
	try {
		const raw = localStorage.getItem(STORE_KEY);
		const parsed = raw ? JSON.parse(raw) : {};
		return parsed && typeof parsed === 'object' ? parsed : {};
	} catch {
		return {};
	}
}
function writeStore(store: Record<string, DotMatrixPreset>) {
	try {
		localStorage.setItem(STORE_KEY, JSON.stringify(store));
		return true;
	} catch {
		return false;
	}
}

function fillPresetSelect(selected?: string) {
	presetSelect.replaceChildren();
	const builtIn = document.createElement('optgroup');
	builtIn.label = 'Built in';
	for (const name of PRESET_NAMES) builtIn.append(new Option(name, `builtin:${name}`));
	presetSelect.append(builtIn);
	const saved = Object.keys(readStore());
	if (saved.length) {
		const group = document.createElement('optgroup');
		group.label = 'Saved';
		for (const name of saved) group.append(new Option(name, `saved:${name}`));
		presetSelect.append(group);
	}
	presetSelect.value = selected ?? 'builtin:mint';
}

function applyPreset(preset: unknown, source: string) {
	presetError.textContent = '';
	try {
		const warnings = display.loadPreset(preset);
		messagesInput.value = toText(display.getMessages());
		messageError.textContent = '';
		syncControls();
		announce();
		presetStatus.textContent = `Loaded ${source}.` + (warnings.length ? ` Adjusted: ${warnings.join('; ')}.` : '');
	} catch (error) {
		if (!(error instanceof DotMatrixError)) throw error;
		presetError.textContent = `Could not load ${source}: ${error.message}`;
	}
}

presetSelect.addEventListener('change', () => {
	const [kind, name] = presetSelect.value.split(/:(.*)/s) as [string, string];
	if (kind === 'builtin') applyPreset(PRESETS[name as PresetName], `preset ${name}`);
	else applyPreset(readStore()[name], `saved preset ${name}`);
});

$('preset-save').addEventListener('click', () => {
	const input = $<HTMLInputElement>('preset-name');
	const name = input.value.trim();
	presetError.textContent = '';
	if (!name) {
		presetError.textContent = 'Give the preset a name first.';
		input.focus();
		return;
	}
	const store = readStore();
	store[name] = display.toPreset();
	if (!writeStore(store)) {
		presetError.textContent = 'This browser blocked saving. Export the JSON instead.';
		return;
	}
	fillPresetSelect(`saved:${name}`);
	presetStatus.textContent = `Saved "${name}".`;
});

const presetJson = () => JSON.stringify(display.toPreset(), null, 2);

$('export-file').addEventListener('click', () => {
	const url = URL.createObjectURL(new Blob([presetJson()], { type: 'application/json' }));
	const a = document.createElement('a');
	a.href = url;
	a.download = 'dot-matrix-preset.json';
	a.click();
	setTimeout(() => URL.revokeObjectURL(url), 1000);
	presetStatus.textContent = 'Exported dot-matrix-preset.json.';
});

$('export-copy').addEventListener('click', async () => {
	try {
		await navigator.clipboard.writeText(presetJson());
		presetStatus.textContent = 'Copied preset JSON.';
	} catch {
		presetError.textContent = 'Clipboard unavailable. Use Export JSON file instead.';
	}
});

$<HTMLInputElement>('import-file').addEventListener('change', async (event) => {
	const input = event.currentTarget as HTMLInputElement;
	const file = input.files?.[0];
	if (!file) return;
	let parsed: unknown;
	try {
		parsed = JSON.parse(await file.text());
	} catch {
		presetError.textContent = `Could not load ${file.name}: it isn't valid JSON.`;
		input.value = '';
		return;
	}
	applyPreset(parsed, file.name);
	input.value = '';
});

$('reset').addEventListener('click', () => {
	applyPreset({ ...PRESETS.mint, messages: DEFAULT_MESSAGES }, 'the default');
	fillPresetSelect();
});

fillPresetSelect();
syncControls();
syncToggle();
announce();
