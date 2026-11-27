/**
 * WebGL2 programs for the signal display engine.
 *
 * Stage order follows the handoff reference (capture/capture.js):
 *   1. display pass (MRT): coherent row/vertical displacement → channel
 *      offsets → per-channel history (decay) or timestamped echoes
 *      (sequence) → material gain, aperture, grain, current-emission
 *      whitening. Writes history, signal and a scalar emission snapshot.
 *   2. optics: separable Gaussian blurs (focus and close bloom at full
 *      resolution, broad bloom at 1/2, halo at 1/4), then an additive
 *      composite over the background with sub-pixel camera drift.
 *
 * Pixel convention: textures uploaded from canvases (source, grain) have row
 * 0 at the top; textures written by GL have row 0 at the bottom (GL rows).
 * Shaders convert explicitly.
 */

export const VERT = `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }`;

export const DISPLAY_FRAG = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uSrc;    // RGBA8, unpremultiplied, row 0 = top
uniform sampler2D uHist;   // history, GL rows
uniform sampler2D uGrain;  // R32F in [-0.5, 0.5), row 0 = top
uniform sampler2D uE0a; uniform sampler2D uE0b;
uniform sampler2D uE1a; uniform sampler2D uE1b;
uniform sampler2D uE2a; uniform sampler2D uE2b;
uniform vec3 uEchoMix;
uniform ivec3 uEchoValid;
uniform ivec2 uSize;
uniform float uT;
uniform float uExposure;
uniform vec2 uHot;
uniform vec2 uRefScale;   // working size / 960x600: light patch spread scales with it
uniform int uGrainPhase;
uniform vec3 uDecay;
uniform bool uReset;
uniform int uMode;          // 0 = decay, 1 = sequence
uniform vec3 uStrength;
uniform float uSuppression;
uniform bool uMaterial;     // false: output raw history (diagnostics)
uniform ivec3 uChannelOffset;
uniform float uWarp;
uniform float uAperture;
uniform float uApertureRow;
uniform float uGrainStrength;
uniform float uWhiteThreshold;
uniform float uWhiteStrength;
layout(location = 0) out vec4 oHist;
layout(location = 1) out vec4 oSignal;
layout(location = 2) out vec4 oEmit;

float jsRound(float v) { return floor(v + 0.5); }

void main() {
  int W = uSize.x, H = uSize.y;
  int x = int(gl_FragCoord.x);
  int fy = int(gl_FragCoord.y);
  int y = H - 1 - fy;               // top-down row, as in the reference
  float fx = float(x), ft = float(y);
  int rowOffset = int(jsRound(uWarp * (1.9 * sin(ft * 0.045 + uT * 2.3) + 1.1 * sin(ft * 0.12 - uT * 1.3) + 0.9 * sin(uT * 1.7))));
  int yOffset = int(jsRound(uWarp * 0.8 * sin(ft * 0.035 + uT * 1.4)));
  int yy = clamp(y + yOffset, 0, H - 1);
  int xx = clamp(x + rowOffset, 0, W - 1);
  vec4 s = texelFetch(uSrc, ivec2(xx, yy), 0);
  vec4 sr = texelFetch(uSrc, ivec2(clamp(xx + uChannelOffset.x, 0, W - 1), yy), 0);
  vec4 sg = texelFetch(uSrc, ivec2(clamp(xx + uChannelOffset.y, 0, W - 1), yy), 0);
  vec4 sb = texelFetch(uSrc, ivec2(clamp(xx + uChannelOffset.z, 0, W - 1), yy), 0);
  vec3 value = vec3(sr.r * sr.a, sg.g * sg.a, sb.b * sb.a);
  float emission = max(max(s.r, s.g), s.b) * s.a;

  vec3 energy;
  if (uMode == 1) {
    ivec2 p = ivec2(x, fy);
    vec3 trace = vec3(
      uEchoValid.x == 1 ? mix(texelFetch(uE0a, p, 0).r, texelFetch(uE0b, p, 0).r, uEchoMix.x) : 0.0,
      uEchoValid.y == 1 ? mix(texelFetch(uE1a, p, 0).r, texelFetch(uE1b, p, 0).r, uEchoMix.y) : 0.0,
      uEchoValid.z == 1 ? mix(texelFetch(uE2a, p, 0).r, texelFetch(uE2b, p, 0).r, uEchoMix.z) : 0.0);
    energy = min(vec3(1.0), value + trace * uStrength * (1.0 - uSuppression * s.a));
  } else {
    vec3 memory = uReset ? vec3(0.0) : texelFetch(uHist, ivec2(x, fy), 0).rgb * uDecay;
    energy = max(value, memory);
  }

  vec3 v;
  if (uMaterial) {
    float breathing = 1.0 + 0.07 * cos(ft * 0.027 - uT * 1.15);
    float aperture = (1.0 - uAperture * (0.5 + 0.5 * cos(fx * 6.283185307179586 / 3.0))) * (1.0 - uApertureRow * (0.5 + 0.5 * cos(ft * 1.5707963267948966)));
    vec2 d = (vec2(fx, ft) - uHot) / uRefScale;
    float distance = d.x * d.x / 95000.0 + d.y * d.y / 44000.0;
    float gain = (0.86 + 0.18 / (1.0 + distance) + 0.08 * sin(fx / 93.0 + ft / 72.0 + uT * 0.65)) * aperture * uExposure * breathing;
    // Whitening follows current emission, never residual history.
    vec3 hot = max(vec3(0.0), value - uWhiteThreshold) / (1.0 - uWhiteThreshold);
    float noise = texelFetch(uGrain, ivec2((x + uGrainPhase) % W, y), 0).r;
    v = energy * gain + hot * (1.0 - s.rgb) * uWhiteStrength + noise * uGrainStrength * energy;
  } else {
    v = energy;
  }
  oHist = vec4(energy, 1.0);
  oSignal = vec4(clamp(v, 0.0, 1.0), 1.0);
  oEmit = vec4(emission, 0.0, 0.0, 1.0);
}`;

/** Copy with bilinear filtering: used to downsample by 2. */
export const COPY_FRAG = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform vec2 uOutSize;
out vec4 o;
void main() { o = texture(uTex, gl_FragCoord.xy / uOutSize); }`;

/** One direction of a separable Gaussian; weights for offsets 0..R. */
export const BLUR_FRAG = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform vec2 uOutSize;
uniform vec2 uDir;        // texel step in uv
uniform int uRadius;
uniform float uW[40];
out vec4 o;
void main() {
  vec2 uv = gl_FragCoord.xy / uOutSize;
  vec4 acc = texture(uTex, uv) * uW[0];
  for (int i = 1; i <= 39; i++) {
    if (i > uRadius) break;
    acc += (texture(uTex, uv + uDir * float(i)) + texture(uTex, uv - uDir * float(i))) * uW[i];
  }
  o = acc;
}`;

/** Additive composite: background + weighted blurred signal, with drift. */
export const COMPOSITE_FRAG = `#version 300 es
precision highp float;
uniform sampler2D uL0; uniform sampler2D uL1; uniform sampler2D uL2; uniform sampler2D uL3;
uniform vec4 uAlpha;
uniform vec2 uSize;
uniform vec2 uDrift;      // reference px, canvas convention (+y down)
uniform vec3 uBackground;
out vec4 o;
void main() {
  vec2 uv = (gl_FragCoord.xy - vec2(uDrift.x, -uDrift.y)) / uSize;
  vec3 c = uBackground
    + texture(uL0, uv).rgb * uAlpha.x
    + texture(uL1, uv).rgb * uAlpha.y
    + texture(uL2, uv).rgb * uAlpha.z
    + texture(uL3, uv).rgb * uAlpha.w;
  o = vec4(min(c, vec3(1.0)), 1.0);
}`;

export function compile(gl: WebGL2RenderingContext, vs: string, fs: string): WebGLProgram {
	const make = (type: number, src: string) => {
		const sh = gl.createShader(type)!;
		gl.shaderSource(sh, src);
		gl.compileShader(sh);
		if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error('Shader compile failed: ' + gl.getShaderInfoLog(sh));
		return sh;
	};
	const p = gl.createProgram()!;
	const v = make(gl.VERTEX_SHADER, vs);
	const f = make(gl.FRAGMENT_SHADER, fs);
	gl.attachShader(p, v);
	gl.attachShader(p, f);
	gl.bindAttribLocation(p, 0, 'aPos');
	gl.linkProgram(p);
	gl.deleteShader(v);
	gl.deleteShader(f);
	if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error('Program link failed: ' + gl.getProgramInfoLog(p));
	return p;
}

export function texture(gl: WebGL2RenderingContext, w: number, h: number, internal: number, format: number, type: number, filter: number, data: ArrayBufferView | null = null): WebGLTexture {
	const t = gl.createTexture()!;
	gl.bindTexture(gl.TEXTURE_2D, t);
	gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, data);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
	return t;
}

/** Normalised Gaussian weights for offsets 0..R (sigma in texels). */
export function gaussian(sigma: number): Float32Array {
	const w = new Float32Array(40);
	if (sigma < 0.05) {
		w[0] = 1;
		return w;
	}
	const r = Math.min(39, Math.ceil(sigma * 3));
	let sum = 0;
	for (let i = 0; i <= r; i++) {
		w[i] = Math.exp(-(i * i) / (2 * sigma * sigma));
		sum += i === 0 ? w[i] : 2 * w[i];
	}
	for (let i = 0; i <= r; i++) w[i] /= sum;
	return w;
}
export const radiusOf = (sigma: number) => (sigma < 0.05 ? 0 : Math.min(39, Math.ceil(sigma * 3)));
