# @fieldcraft-labs/dot-matrix

A hardware-style dot-matrix character display for the browser. Fixed 5×7 emitters that are only ever on or off, characters that scramble through discrete glyphs and settle left to right, and a short, stationary afterglow where dots switch off. It draws on a canvas you provide: no casing, CSS or images, and no dependencies.

## Install

```sh
npm install @fieldcraft-labs/dot-matrix
```

## Quick start

```ts
import { createDotMatrix, DotMatrixError } from '@fieldcraft-labs/dot-matrix';

const canvas = document.querySelector('canvas')!;
const display = createDotMatrix(canvas, {
	messages: ['HELLO', ['TWO', 'LINES']],
	preset: 'amber',
});

display.load(['NEW TEXT']); // scrambles from what's on screen
display.update({ trail: 0.5 }); // returns warnings for clamped values
display.pause();
display.play();

try {
	display.load(['PRICE €5']);
} catch (error) {
	if (error instanceof DotMatrixError) console.warn(error.message); // Unsupported character "€" …
}

display.destroy();
```

The display sets the canvas's drawing-buffer size (`display.size`); style its CSS size however you like. `width: 100%; height: auto` keeps the aspect ratio.

Mark the canvas `aria-hidden="true"` and put the text somewhere readable. `display.getMessages()` returns it.

## Behaviour

- **Lifecycle:** playback stops while the canvas is offscreen or the tab is hidden, and resumes without jumping ahead. `pause()` stays paused until `play()`.
- **Reduced motion:** with `prefers-reduced-motion: reduce`, the display shows the first message settled and schedules no frames. Each of these can be switched off with an option.
- **Frame rate:** frames are capped at `maxFps` (default 30). Playback composites cached sprite layers and never reads pixels back.

## API

### `createDotMatrix(canvas, options?)`

Creates a display on `canvas` and returns a `DotMatrix`. Throws `DotMatrixError` for invalid options.

`DotMatrixOptions`:

| Option | Default | |
| --- | --- | --- |
| `messages` | `['DOT MATRIX']` | `DotMessage[]`: each is one line, or an array of lines |
| `preset` | `'mint'` | A `PresetName` or a `DotMatrixPreset` object |
| `settings` | none | `Partial<DotMatrixSettings>` applied over the preset |
| `glyphs` | none | Extra or replacement 5×7 glyphs (`Glyph`), keyed by character |
| `limits` | 4 lines, 64 characters, 16 messages | `Partial<DotMatrixLimits>`, up to 8, 128 and 64 |
| `autoplay` | `true` | `false` starts paused |
| `pauseOffscreen` | `true` | Stop while offscreen |
| `pauseWhenHidden` | `true` | Stop while the tab is hidden |
| `respectReducedMotion` | `true` | Settled still, no frames, under reduced motion |

### `DotMatrix`

| Member | |
| --- | --- |
| `load(messages)` | Show new messages. Scrambles from the characters on screen to the first, then cycles them. Under reduced motion it switches straight to the settled message |
| `update(settings)` | Merge settings. Returns warnings for clamped values |
| `loadPreset(preset)` | Apply a preset name or object, including its messages when present. Returns warnings |
| `toPreset()` | Current settings and messages as a `DotMatrixPreset` |
| `getSettings()`, `getMessages()` | Copies of the current settings and messages |
| `play()`, `pause()`, `replay()` | Transport. `replay()` restarts from the entrance |
| `destroy()` | Stop and release everything. Later calls do nothing |
| `paused`, `running`, `destroyed` | State |
| `elapsed` | Animation time in ms, excluding time spent stopped. Settable |
| `activeMessage` | Index of the message held or being left |
| `size` | The drawing-buffer size the display set |
| `render(ms, still?)` | Draw the frame at `ms` (for stills, tests and custom clocks; pause first) |
| `charactersAt(ms, still?)`, `maskFor(chars)` | The characters and dot mask at a time |
| `inspect()` | A read-only `DotMatrixState` snapshot: `slots`, `rows`, `grid` (`Dot[]`), `mask`, `history`, `messages`, `renders` |

`SETTLED_MS` is the time, in ms, used for settled stills.

### Settings

`DotMatrixSettings` has twelve keys: `color`, `glow` (`#rrggbb`), `brightness`, `flicker`, `aberration`, `glowStrength`, `pixelVariation`, `holdMs`, `transitionMs`, `scrambleMs`, `trail` and `maxFps`.

- `SETTING_KEYS` lists the keys in display order.
- `SETTING_BOUNDS` gives `[min, max]` for each `NumericSetting`.
- `resolveSettings(overrides, base)` validates and merges settings, and returns `ResolvedSettings` (`{ settings, warnings }`).
- Non-finite numbers, wrong types, unknown keys and bad colours throw. Finite out-of-range numbers are clamped.

### Presets

A preset is versioned JSON:

```json
{ "kind": "dot-matrix", "version": 1, "settings": { "color": "#BCEED6", "...": "..." }, "messages": ["OPTIONAL"] }
```

| Export | |
| --- | --- |
| `PRESETS`, `PRESET_NAMES` | Built-ins: `mint` (the default), `amber`, `red`, `white`. `PresetName` is their union |
| `DEFAULT_SETTINGS` | The `mint` settings |
| `PRESET_KIND`, `PRESET_VERSION` | `'dot-matrix'` and `1` |
| `parsePreset(value)` | Validates a parsed preset and returns `ParsedPreset` (`{ settings, warnings, messages? }`). A wrong kind or version, a non-object or a wrong-typed setting throws a `DotMatrixError` naming the field |
| `DotMatrixPreset` | The preset type |

### Glyphs

`GLYPHS` is the built-in set: A–Z, 0–9, `' ? ! . -` and space. A `Glyph` is seven rows of five `0`/`1` characters joined by `/`, top row first:

```ts
createDotMatrix(canvas, { glyphs: { ':': '00000/01100/01100/00000/01100/01100/00000' } });
```

Lowercase input displays as uppercase unless you supply a lowercase glyph.

### Errors

`DotMatrixError` is thrown for invalid content, settings or presets. Whatever threw, the display is left unchanged and keeps running.

## Licence

MIT
