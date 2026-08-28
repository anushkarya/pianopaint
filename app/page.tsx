"use client";

import { useEffect, useRef, useState } from "react";

// =====================================================
// COLOUR & PITCH MAPPING
// =====================================================

// The colour is mapped across the physical keyboard from left to right,
// rather than repeating the same colour for every octave.  The existing
// saturated palette is preserved, but the lower register gradually moves
// through warm earthy colours, the middle through rich pink/red/mauve/plum
// and turquoise, and the upper register into bright purple/fuchsia/orange/
// blue/electric-cyan/violet tones.


const KEY_COLOUR_STOPS: Array<[number, string]> = [
  // LOWER / WARM / EARTHY REGISTER
  [0.00, "#351A16"],
  [0.025, "#4A241C"],
  [0.055, "#5B2D22"],
  [0.085, "#70402A"],
  [0.115, "#875335"],
  [0.145, "#6D6B32"],
  [0.175, "#4F6332"],
  [0.205, "#314B55"],
  [0.235, "#536A58"],
  [0.265, "#8D704D"],
  [0.295, "#b84949"],
  [0.325, "#D7B58A"],
  [0.35, "#D9B08F"],
  [0.375, "#c6490f"],
  [0.40, "#dd1c1c"], //G - red
  [0.425, "#F26B5B"],
  [0.45, "#C87555"],
  [0.475, "#83470e"],
  [0.50, "#299369"],

  // MIDDLE REGISTER — MORE CHROMATIC / MIXED
  [0.525, "#7E332E"],  // deep red
  [0.55,  "#B83F58"],  // crimson rose
  [0.575, "#D83B70"],  // hot pink
  [0.60,  "#ae6941"],  // magenta-mauve
  [0.625, "#7545A8"],  // violet
  [0.65,  "#4B4DB8"],  // indigo
  [0.675, "#315FAE"],  // deep blue
  [0.70,  "#287FB5"],   // blue-teal
  [0.725, "#20AFA9"],  // turquoise
  [0.75,  "#42b294"],  // turquoise-green
  [0.775, "#43BFE0"],  // cyan-blue
  [0.80,  "#132dd6"],  // periwinkle

  // UPPER / COOL / BRIGHT REGISTER
  [0.815, "#7A35E8"],  // bright purple
  [0.835, "#A83DE8"],  // vivid violet
  [0.86,  "#E51B91"],  // fuchsia
  [0.885, "#F04F8A"],  // pink-coral
  [0.90,  "#F36B35"],  // orange-coral
  [0.92,  "#35C86A"],  // bright green
  [0.94,  "#2458F5"],  // electric blue
  [0.955, "#57BFFF"],  // sky blue
  [0.97,  "#19D9E8"],  // electric cyan
  [0.985, "#48F0D5"],  // bright cyan-green
  [1.00,  "#7B4DFF"],  // violet
];

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  return [
    parseInt(clean.slice(0, 2), 16) / 255,
    parseInt(clean.slice(2, 4), 16) / 255,
    parseInt(clean.slice(4, 6), 16) / 255,
  ];
}

function colourForKeyboardPosition(note: number): [number, number, number] {
  // Keep the existing full piano MIDI range used by the project.
  // This gives a smooth left-to-right colour temperature across the keys.
  const position = Math.min(Math.max((note - 21) / 87, 0), 1);

  for (let i = 0; i < KEY_COLOUR_STOPS.length - 1; i++) {
    const [p1, c1] = KEY_COLOUR_STOPS[i];
    const [p2, c2] = KEY_COLOUR_STOPS[i + 1];

    if (position <= p2) {
      const t = (position - p1) / Math.max(p2 - p1, 0.0001);
      const a = hexToRgb(c1);
      const b = hexToRgb(c2);

      return [
        a[0] + (b[0] - a[0]) * t,
        a[1] + (b[1] - a[1]) * t,
        a[2] + (b[2] - a[2]) * t,
      ];
    }
  }

  return hexToRgb(KEY_COLOUR_STOPS[KEY_COLOUR_STOPS.length - 1][1]);
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  h = (((h % 360) + 360) % 360) / 360;

  const hue2rgb = (p: number, q: number, t: number) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };

  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;

  return [
    hue2rgb(p, q, h + 1 / 3),
    hue2rgb(p, q, h),
    hue2rgb(p, q, h - 1 / 3),
  ];
}

// =====================================================
// SHADERS
// =====================================================

const BASE_VERTEX = `#version 300 es
precision highp float;

layout(location = 0) in vec2 aPosition;

out vec2 vUv;
out vec2 vL;
out vec2 vR;
out vec2 vT;
out vec2 vB;

uniform vec2 texelSize;

void main() {
  vUv = aPosition * 0.5 + 0.5;
  vL = vUv - vec2(texelSize.x, 0.0);
  vR = vUv + vec2(texelSize.x, 0.0);
  vT = vUv + vec2(0.0, texelSize.y);
  vB = vUv - vec2(0.0, texelSize.y);
  gl_Position = vec4(aPosition, 0.0, 1.0);
}
`;

const CLEAR_FRAG = `#version 300 es
precision mediump float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uTexture;
uniform float value;

void main() {
  fragColor = value * texture(uTexture, vUv);
}
`;

const SPLAT_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uTarget;
uniform float aspectRatio;
uniform vec3 color;
uniform vec2 point;
uniform float radius;
uniform float angle;
uniform float stretch;

void main() {
  vec2 p = vUv - point;
  p.x *= aspectRatio;

  float c = cos(angle);
  float s = sin(angle);
  vec2 q = vec2(
    p.x * c - p.y * s,
    p.x * s + p.y * c
  );

  // The initial mark is intentionally compact and organic. The
  // fluid simulation, not the splat geometry, creates the later flow.
  q.x /= max(stretch, 0.9);

  float r = length(q);
  float a = atan(q.y, q.x);

  // Broad, low-frequency deformation keeps the silhouette naturally
  // rounded. The previous higher-frequency detail could create tiny
  // zig-zag teeth along the edge, so the contour is deliberately
  // smoother and more flowing here.
  float organic =
      1.0
      + 0.075 * sin(a * 2.0 + 1.3)
      + 0.045 * sin(a * 3.0 - 0.7)
      + 0.022 * sin(a * 5.0 + 2.1);

  float edge = max(radius, 0.00001) * organic;

  // Wider smooth falloff gives the pigment a soft, rounded wet edge
  // instead of a hard digital contour.
  float core = 1.0 - smoothstep(edge * 0.58, edge * 1.06, r);

  // Subtle cloudy density variation inside the wet pigment.
  float cloud =
      0.96
      + 0.04 * sin(a * 4.0 + r * 95.0)
      + 0.025 * sin(a * 8.0 - r * 55.0);

  float splat = clamp(core * cloud, 0.0, 1.0);

  vec3 base = texture(uTarget, vUv).rgb;

  // Pure pigment accumulation. No alpha-to-white compositing.
  fragColor = vec4(base + splat * color, 1.0);
}
`;

const ADVECTION_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uVelocity;
uniform sampler2D uSource;
uniform vec2 texelSize;
uniform float dt;
uniform float dissipation;

void main() {
  vec2 velocity = texture(uVelocity, vUv).xy;
  vec2 coord = vUv - dt * velocity * texelSize;
  vec4 result = texture(uSource, coord);
  float decay = 1.0 + dissipation * dt;
  fragColor = result / decay;
}
`;

const DIVERGENCE_FRAG = `#version 300 es
precision mediump float;

in vec2 vUv;
in vec2 vL;
in vec2 vR;
in vec2 vT;
in vec2 vB;

out vec4 fragColor;
uniform sampler2D uVelocity;

void main() {
  float L = texture(uVelocity, vL).x;
  float R = texture(uVelocity, vR).x;
  float T = texture(uVelocity, vT).y;
  float B = texture(uVelocity, vB).y;

  vec2 C = texture(uVelocity, vUv).xy;
  if (vL.x < 0.0) L = -C.x;
  if (vR.x > 1.0) R = -C.x;
  if (vT.y > 1.0) T = -C.y;
  if (vB.y < 0.0) B = -C.y;

  fragColor = vec4(0.5 * (R - L + T - B), 0.0, 0.0, 1.0);
}
`;

const CURL_FRAG = `#version 300 es
precision mediump float;

in vec2 vUv;
in vec2 vL;
in vec2 vR;
in vec2 vT;
in vec2 vB;

out vec4 fragColor;
uniform sampler2D uVelocity;

void main() {
  float L = texture(uVelocity, vL).y;
  float R = texture(uVelocity, vR).y;
  float T = texture(uVelocity, vT).x;
  float B = texture(uVelocity, vB).x;

  float curl = 0.5 * (R - L - T + B);
  fragColor = vec4(curl, 0.0, 0.0, 1.0);
}
`;

const VORTICITY_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;
in vec2 vL;
in vec2 vR;
in vec2 vT;
in vec2 vB;

out vec4 fragColor;

uniform sampler2D uVelocity;
uniform sampler2D uCurl;
uniform float curlStrength;
uniform float dt;

void main() {
  float L = texture(uCurl, vL).x;
  float R = texture(uCurl, vR).x;
  float T = texture(uCurl, vT).x;
  float B = texture(uCurl, vB).x;
  float C = texture(uCurl, vUv).x;

  vec2 force = 0.5 * vec2(abs(T) - abs(B), abs(R) - abs(L));
  force /= length(force) + 0.0001;
  force *= curlStrength * C;
  force.y *= -1.0;

  vec2 velocity = texture(uVelocity, vUv).xy;
  fragColor = vec4(velocity + force * dt, 0.0, 1.0);
}
`;

const PRESSURE_FRAG = `#version 300 es
precision mediump float;

in vec2 vUv;
in vec2 vL;
in vec2 vR;
in vec2 vT;
in vec2 vB;

out vec4 fragColor;

uniform sampler2D uPressure;
uniform sampler2D uDivergence;

void main() {
  float L = texture(uPressure, vL).x;
  float R = texture(uPressure, vR).x;
  float T = texture(uPressure, vT).x;
  float B = texture(uPressure, vB).x;
  float div = texture(uDivergence, vUv).x;

  fragColor = vec4((L + R + B + T - div) * 0.25, 0.0, 0.0, 1.0);
}
`;

const GRADIENT_SUBTRACT_FRAG = `#version 300 es
precision mediump float;

in vec2 vUv;
in vec2 vL;
in vec2 vR;
in vec2 vT;
in vec2 vB;

out vec4 fragColor;

uniform sampler2D uPressure;
uniform sampler2D uVelocity;

void main() {
  float L = texture(uPressure, vL).x;
  float R = texture(uPressure, vR).x;
  float T = texture(uPressure, vT).x;
  float B = texture(uPressure, vB).x;

  vec2 velocity = texture(uVelocity, vUv).xy;
  velocity -= vec2(R - L, T - B);

  fragColor = vec4(velocity, 0.0, 1.0);
}
`;

const DISPLAY_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uTexture;
uniform vec3 uPaperColor;

void main() {
  vec2 texel = 1.0 / vec2(textureSize(uTexture, 0));

  // Soft multi-tap blur: wet pigment, not sharp digital streaks.
  vec3 dye = texture(uTexture, vUv).rgb * 0.30;
  dye += texture(uTexture, vUv + texel * vec2(1.0, 0.0)).rgb * 0.12;
  dye += texture(uTexture, vUv + texel * vec2(-1.0, 0.0)).rgb * 0.12;
  dye += texture(uTexture, vUv + texel * vec2(0.0, 1.0)).rgb * 0.12;
  dye += texture(uTexture, vUv + texel * vec2(0.0, -1.0)).rgb * 0.12;
  dye += texture(uTexture, vUv + texel * vec2(1.0, 1.0)).rgb * 0.055;
  dye += texture(uTexture, vUv + texel * vec2(-1.0, 1.0)).rgb * 0.055;
  dye += texture(uTexture, vUv + texel * vec2(1.0, -1.0)).rgb * 0.055;
  dye += texture(uTexture, vUv + texel * vec2(-1.0, -1.0)).rgb * 0.055;

  dye = max(dye, vec3(0.0));
  float density = max(max(dye.r, dye.g), dye.b);
  vec3 pigment = dye / max(density, 0.00001);

  // The edge remains coloured all the way down; it never becomes a
  // white glowing boundary before fading into the paper.
  float inkMask = smoothstep(0.0025, 0.022, density);
  float richness = 0.68 + 0.32 * smoothstep(0.025, 0.55, density);

  vec3 result = mix(uPaperColor, pigment * richness, inkMask);
  fragColor = vec4(result, 1.0);
}
`;

// =====================================================
// WEBGL TYPES & HELPERS
// =====================================================

type FBO = {
  texture: WebGLTexture;
  fbo: WebGLFramebuffer;
  width: number;
  height: number;
};

type DoubleFBO = {
  width: number;
  height: number;
  read: FBO;
  write: FBO;
  swap: () => void;
};

function compileShader(gl: WebGL2RenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) throw new Error("Could not create shader.");
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(shader) || "Shader compilation failed.");
  }
  return shader;
}

function createProgram(gl: WebGL2RenderingContext, vsSource: string, fsSource: string) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSource);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSource);
  const program = gl.createProgram();

  if (!program) throw new Error("Could not create program.");

  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(program) || "Program linking failed.");
  }

  const uniforms: Record<string, WebGLUniformLocation> = {};
  const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);

  for (let i = 0; i < count; i++) {
    const info = gl.getActiveUniform(program, i);
    if (!info) continue;
    const location = gl.getUniformLocation(program, info.name);
    if (location) uniforms[info.name] = location;
  }

  gl.deleteShader(vs);
  gl.deleteShader(fs);

  return { program, uniforms };
}

function createFBO(
  gl: WebGL2RenderingContext,
  width: number,
  height: number,
  internalFormat: number,
  format: number,
  type: number,
  filter: number
): FBO {
  const texture = gl.createTexture();
  const fbo = gl.createFramebuffer();

  if (!texture || !fbo) throw new Error("Could not create framebuffer.");

  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, width, height, 0, format, type, null);

  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);

  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
    throw new Error("Framebuffer incomplete.");
  }

  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { texture, fbo, width, height };
}

function createDoubleFBO(
  gl: WebGL2RenderingContext,
  width: number,
  height: number,
  internalFormat: number,
  format: number,
  type: number,
  filter: number
): DoubleFBO {
  let a = createFBO(gl, width, height, internalFormat, format, type, filter);
  let b = createFBO(gl, width, height, internalFormat, format, type, filter);

  return {
    width,
    height,
    get read() { return a; },
    get write() { return b; },
    swap() {
      const tmp = a;
      a = b;
      b = tmp;
    },
  };
}

function deleteFBO(gl: WebGL2RenderingContext, fbo: FBO | null) {
  if (!fbo) return;
  gl.deleteTexture(fbo.texture);
  gl.deleteFramebuffer(fbo.fbo);
}

function deleteDoubleFBO(gl: WebGL2RenderingContext, fbo: DoubleFBO | null) {
  if (!fbo) return;
  deleteFBO(gl, fbo.read);
  deleteFBO(gl, fbo.write);
}

// Convert a MIDI note number to a readable piano note name.
function midiToName(note: number): string {
  const names = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  const octave = Math.floor(note / 12) - 1;
  return `${names[note % 12]}${octave}`;
}

// =====================================================
// MAIN APP COMPONENT
// =====================================================

export default function Home() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const splatRef = useRef<
    ((
      x: number,
      y: number,
      dx: number,
      dy: number,
      color: [number, number, number],
      radius: number,
      angle: number,
      stretch: number,
      velocityScale?: number,
      dyeScale?: number
    ) => void) | null
  >(null);

  const heldNotes = useRef<Set<number>>(new Set());
  const delayedSplats = useRef<number[]>([]);
  const [midiStatus, setMidiStatus] = useState("Connecting to MIDI...");
  const [activeNotes, setActiveNotes] = useState(0);
  const [lastNote, setLastNote] = useState("--");
  const [lastVelocity, setLastVelocity] = useState(0);
  const [glError, setGlError] = useState<string | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas === null) return;
    const canvasElement: HTMLCanvasElement = canvas;

    const glContext = canvasElement.getContext("webgl2", {
      alpha: false,
      depth: false,
      stencil: false,
      antialias: false,
      preserveDrawingBuffer: false,
    });

    if (!glContext) {
      setGlError("WebGL2 is not supported in your browser.");
      return;
    }

    const gl: WebGL2RenderingContext = glContext;

    if (!gl.getExtension("EXT_color_buffer_float")) {
      setGlError("Your GPU does not support float framebuffers required for fluid simulation.");
      return;
    }

    gl.getExtension("OES_texture_float_linear");

    // High-level fluid physics tuned for watercolor swirling
    const SIM_RES = 256;
    const DYE_RES = 1024;
    const PRESSURE_ITERATIONS = 24;
    const CURL_STRENGTH = 42.0;
    const VELOCITY_DISSIPATION = 0.30;
    const DENSITY_DISSIPATION = 0.00016;

    const quadBuffer = gl.createBuffer();
    const indexBuffer = gl.createBuffer();

    if (!quadBuffer || !indexBuffer) {
      setGlError("Could not initialize WebGL buffers.");
      return;
    }

    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array([0, 1, 2, 2, 1, 3]), gl.STATIC_DRAW);

    let programs: Record<string, ReturnType<typeof createProgram>>;

    try {
      programs = {
        clear: createProgram(gl, BASE_VERTEX, CLEAR_FRAG),
        splat: createProgram(gl, BASE_VERTEX, SPLAT_FRAG),
        advection: createProgram(gl, BASE_VERTEX, ADVECTION_FRAG),
        divergence: createProgram(gl, BASE_VERTEX, DIVERGENCE_FRAG),
        curl: createProgram(gl, BASE_VERTEX, CURL_FRAG),
        vorticity: createProgram(gl, BASE_VERTEX, VORTICITY_FRAG),
        pressure: createProgram(gl, BASE_VERTEX, PRESSURE_FRAG),
        gradient: createProgram(gl, BASE_VERTEX, GRADIENT_SUBTRACT_FRAG),
        display: createProgram(gl, BASE_VERTEX, DISPLAY_FRAG),
      };
    } catch (error) {
      setGlError(error instanceof Error ? error.message : "Could not compile WebGL shaders.");
      return;
    }

    let velocity: DoubleFBO | null = null;
    let dye: DoubleFBO | null = null;
    let divergence: FBO | null = null;
    let curl: FBO | null = null;
    let pressure: DoubleFBO | null = null;

    function getResolution(base: number) {
      const aspect = canvasElement.clientWidth / Math.max(canvasElement.clientHeight, 1);
      if (aspect > 1) {
        return { width: Math.round(base * aspect), height: Math.round(base) };
      }
      return { width: Math.round(base), height: Math.round(base / Math.max(aspect, 0.1)) };
    }

    function initFBOs() {
      deleteDoubleFBO(gl, velocity);
      deleteDoubleFBO(gl, dye);
      deleteFBO(gl, divergence);
      deleteFBO(gl, curl);
      deleteDoubleFBO(gl, pressure);

      const sim = getResolution(SIM_RES);
      const dyeRes = getResolution(DYE_RES);

      velocity = createDoubleFBO(gl, sim.width, sim.height, gl.RG16F, gl.RG, gl.HALF_FLOAT, gl.LINEAR);
      dye = createDoubleFBO(gl, dyeRes.width, dyeRes.height, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.LINEAR);
      divergence = createFBO(gl, sim.width, sim.height, gl.R16F, gl.RED, gl.HALF_FLOAT, gl.NEAREST);
      curl = createFBO(gl, sim.width, sim.height, gl.R16F, gl.RED, gl.HALF_FLOAT, gl.NEAREST);
      pressure = createDoubleFBO(gl, sim.width, sim.height, gl.R16F, gl.RED, gl.HALF_FLOAT, gl.NEAREST);
    }

    function blit(target: WebGLFramebuffer | null, width: number, height: number) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, target);
      gl.viewport(0, 0, width, height);

      gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

      gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
    }

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = Math.floor(canvasElement.clientWidth * dpr);
      const height = Math.floor(canvasElement.clientHeight * dpr);

      if (width <= 0 || height <= 0) return;

      if (canvasElement.width !== width || canvasElement.height !== height) {
        canvasElement.width = width;
        canvasElement.height = height;
        initFBOs();
      }
    }

    resize();
    if (!velocity || !dye || !divergence || !curl || !pressure) {
      initFBOs();
    }

    window.addEventListener("resize", resize);

    function splat(
      x: number,
      y: number,
      dx: number,
      dy: number,
      color: [number, number, number],
      radius: number,
      angle: number,
      stretch: number,
      velocityScale = 1,
      dyeScale = 1
    ) {
      if (!velocity || !dye) return;

      gl.useProgram(programs.splat.program);

      // Splat Velocity Field
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, velocity.read.texture);
      gl.uniform1i(programs.splat.uniforms.uTarget, 0);
      gl.uniform1f(programs.splat.uniforms.aspectRatio, canvasElement.width / canvasElement.height);
      gl.uniform2f(programs.splat.uniforms.point, x, y);
      gl.uniform1f(programs.splat.uniforms.angle, angle);
      gl.uniform1f(programs.splat.uniforms.stretch, stretch);
      gl.uniform3f(programs.splat.uniforms.color, dx * velocityScale, dy * velocityScale, 0);
      gl.uniform1f(programs.splat.uniforms.radius, radius);

      blit(velocity.write.fbo, velocity.width, velocity.height);
      velocity.swap();

      // Splat Paint Color
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, dye.read.texture);
      gl.uniform1i(programs.splat.uniforms.uTarget, 0);
      gl.uniform2f(programs.splat.uniforms.point, x, y);
      gl.uniform1f(programs.splat.uniforms.angle, angle);
      gl.uniform1f(programs.splat.uniforms.radius, radius * 0.85);
      gl.uniform1f(programs.splat.uniforms.stretch, stretch);
      gl.uniform3f(programs.splat.uniforms.color, color[0] * dyeScale, color[1] * dyeScale, color[2] * dyeScale);

      blit(dye.write.fbo, dye.width, dye.height);
      dye.swap();
    }

    splatRef.current = splat;

    function step(dt: number) {
      if (!velocity || !dye || !divergence || !curl || !pressure) return;

      gl.disable(gl.BLEND);

      // Curl
      gl.useProgram(programs.curl.program);
      gl.uniform2f(programs.curl.uniforms.texelSize, 1 / velocity.width, 1 / velocity.height);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, velocity.read.texture);
      gl.uniform1i(programs.curl.uniforms.uVelocity, 0);
      blit(curl.fbo, curl.width, curl.height);

      // Vorticity Confinement
      gl.useProgram(programs.vorticity.program);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, velocity.read.texture);
      gl.uniform1i(programs.vorticity.uniforms.uVelocity, 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, curl.texture);
      gl.uniform1i(programs.vorticity.uniforms.uCurl, 1);
      gl.uniform1f(programs.vorticity.uniforms.curlStrength, CURL_STRENGTH);
      gl.uniform1f(programs.vorticity.uniforms.dt, dt);
      blit(velocity.write.fbo, velocity.width, velocity.height);
      velocity.swap();

      // Divergence
      gl.useProgram(programs.divergence.program);
      gl.uniform2f(programs.divergence.uniforms.texelSize, 1 / velocity.width, 1 / velocity.height);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, velocity.read.texture);
      gl.uniform1i(programs.divergence.uniforms.uVelocity, 0);
      blit(divergence.fbo, divergence.width, divergence.height);

      // Clear Pressure
      gl.useProgram(programs.clear.program);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, pressure.read.texture);
      gl.uniform1i(programs.clear.uniforms.uTexture, 0);
      gl.uniform1f(programs.clear.uniforms.value, 0.85);
      blit(pressure.write.fbo, pressure.width, pressure.height);
      pressure.swap();

      // Pressure Solve
      gl.useProgram(programs.pressure.program);
      gl.uniform2f(programs.pressure.uniforms.texelSize, 1 / pressure.width, 1 / pressure.height);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, divergence.texture);
      gl.uniform1i(programs.pressure.uniforms.uDivergence, 0);

      for (let i = 0; i < PRESSURE_ITERATIONS; i++) {
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, pressure.read.texture);
        gl.uniform1i(programs.pressure.uniforms.uPressure, 1);
        blit(pressure.write.fbo, pressure.width, pressure.height);
        pressure.swap();
      }

      // Gradient Subtract
      gl.useProgram(programs.gradient.program);
      gl.uniform2f(programs.gradient.uniforms.texelSize, 1 / velocity.width, 1 / velocity.height);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, pressure.read.texture);
      gl.uniform1i(programs.gradient.uniforms.uPressure, 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, velocity.read.texture);
      gl.uniform1i(programs.gradient.uniforms.uVelocity, 1);
      blit(velocity.write.fbo, velocity.width, velocity.height);
      velocity.swap();

      // Velocity Advection
      gl.useProgram(programs.advection.program);
      gl.uniform2f(programs.advection.uniforms.texelSize, 1 / velocity.width, 1 / velocity.height);
      gl.uniform1f(programs.advection.uniforms.dt, dt);
      gl.uniform1f(programs.advection.uniforms.dissipation, VELOCITY_DISSIPATION);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, velocity.read.texture);
      gl.uniform1i(programs.advection.uniforms.uVelocity, 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, velocity.read.texture);
      gl.uniform1i(programs.advection.uniforms.uSource, 1);
      blit(velocity.write.fbo, velocity.width, velocity.height);
      velocity.swap();

      // Paint Dye Advection
      gl.uniform2f(programs.advection.uniforms.texelSize, 1 / dye.width, 1 / dye.height);
      gl.uniform1f(programs.advection.uniforms.dissipation, DENSITY_DISSIPATION);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, velocity.read.texture);
      gl.uniform1i(programs.advection.uniforms.uVelocity, 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, dye.read.texture);
      gl.uniform1i(programs.advection.uniforms.uSource, 1);
      blit(dye.write.fbo, dye.width, dye.height);
      dye.swap();
    }

    function render() {
      if (!dye) return;
      gl.useProgram(programs.display.program);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, dye.read.texture);
      gl.uniform1i(programs.display.uniforms.uTexture, 0);
      gl.uniform3f(programs.display.uniforms.uPaperColor, 0.055, 0.065, 0.075);
      blit(null, canvasElement.width, canvasElement.height);
    }

    let lastTime = performance.now();
    let raf = 0;

    function loop() {
      resize();
      const now = performance.now();
      const dt = Math.min((now - lastTime) / 1000, 0.033);
      lastTime = now;

      step(dt*0.5);
      render();

      raf = requestAnimationFrame(loop);
    }

    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      splatRef.current = null;
      delayedSplats.current.forEach((timer) => window.clearTimeout(timer));
      delayedSplats.current = [];
      deleteDoubleFBO(gl, velocity);
      deleteDoubleFBO(gl, dye);
      deleteFBO(gl, divergence);
      deleteFBO(gl, curl);
      deleteDoubleFBO(gl, pressure);
    };
  }, []);

  // ===================================================
  // MIDI CONNECTION
  // ===================================================

  useEffect(() => {
    if (!("requestMIDIAccess" in navigator)) {
      setMidiStatus("Web MIDI is not supported on this browser.");
      return;
    }

    let cancelled = false;
    const inputs: any[] = [];
    const held = heldNotes.current;

    (navigator as any)
      .requestMIDIAccess()
      .then((access: any) => {
        if (cancelled) return;

        const midiInputs = Array.from(access.inputs.values()) as any[];

        if (midiInputs.length === 0) {
          setMidiStatus("No MIDI keyboard detected. Connect keyboard via USB.");
          return;
        }

        setMidiStatus(`Connected: ${midiInputs.map((i: any) => i.name).join(", ")}`);

        midiInputs.forEach((input: any) => {
          const handler = (message: any) => {
            const [status, note, velocity] = message.data;
            const command = status & 0xf0;

            if (command === 0x90 && velocity > 0) {
              // Every note-on is a new attack, even when the same key
              // is struck repeatedly before a note-off is received.
              held.add(note);
              triggerSplat(note, velocity);
              setLastNote(midiToName(note));
              setLastVelocity(velocity);
              setActiveNotes(held.size);
            }

            if (command === 0x80 || (command === 0x90 && velocity === 0)) {
              held.delete(note);
              setActiveNotes(held.size);
            }
          };

          input.onmidimessage = handler;
          inputs.push(input);
        });
      })
      .catch(() => {
        setMidiStatus("MIDI access was denied.");
      });

    return () => {
      cancelled = true;
      inputs.forEach((input) => {
        input.onmidimessage = null;
      });
    };
  }, []);

  // ===================================================
  // PIANO KEY STRIKE -> INK DYNAMICS
  // ===================================================

  function triggerSplat(note: number, velocity: number) {
    const intensity = Math.min(Math.max(velocity / 127, 0), 1);

    // One colour per physical keyboard position. No neighbouring hues are
    // added to a strike: each note gets one colour from the left-to-right
    // keyboard spectrum, so the same note name can change colour by octave.
    const [baseR, baseG, baseB] = colourForKeyboardPosition(note);

    // Keep the existing vividness while allowing a tiny natural variation
    // in density, not a change of hue.
    const pigment = 0.96 + Math.random() * 0.08;
    const r = Math.min(baseR * pigment, 1);
    const g = Math.min(baseG * pigment, 1);
    const b = Math.min(baseB * pigment, 1);

    // The note's pitch controls the broad region of the canvas, but
    // NOT the direction of travel. A middle chord therefore appears
    // in the middle, while the resulting paint can flow anywhere.
    const pitch = Math.min(Math.max((note - 21) / 87, 0), 1);

    const x = Math.min(
      Math.max(0.10 + pitch * 0.80 + (Math.random() - 0.5) * 0.06, 0.06),
      0.94
    );

    const y = Math.min(
      Math.max(0.76 - pitch * 0.52 + (Math.random() - 0.5) * 0.08, 0.08),
      0.92
    );

    // Keep the travel direction random, but gently bias it toward the
    // other currently-held notes so chords visually draw toward each other.
    // The random component keeps every movement organic and unpredictable.
   const otherNotes = [...heldNotes.current].filter((n) => n !== note);
    let angle: number;

    if (otherNotes.length > 0) {
      let targetX = 0;
      let targetY = 0;

      for (const otherNote of otherNotes) {
        const otherPitch = Math.min(Math.max((otherNote - 21) / 87, 0), 1);
        targetX += Math.min(
          Math.max(0.10 + otherPitch * 0.80, 0.06),
          0.94
        );
        targetY += Math.min(
          Math.max(0.76 - otherPitch * 0.52, 0.08),
          0.92
        );
      }

      targetX /= otherNotes.length;
      targetY /= otherNotes.length;

      const towardX = targetX - x;
      const towardY = targetY - y;
      const towardAngle = Math.atan2(towardY, towardX);
      const randomOffset = (Math.random() - 0.5) * Math.PI * 0.90;
      angle = towardAngle + randomOffset;
    } else {
      angle = Math.random() * Math.PI * 2;
    }

    // Strong separation between soft and hard playing.
    const force =
      (115 + Math.pow(intensity, 1.20) * 2250) *
      (0.90 + Math.random() * 0.20);

    const dx = Math.cos(angle) * force;
    const dy = Math.sin(angle) * force;

    // Initial mark is rounded and compact for roughly the first
    // visual moment. Fluid advection takes over immediately afterward.
    const radius =
      0.016 +
      Math.pow(intensity, 1.08) * 0.078;

    const stretch = 0.97 + Math.random() * 0.08;

    // Wet rounded mark first: almost no movement for a short moment.
    splatRef.current?.(
      x,
      y,
      dx,
      dy,
      [r * 1.28, g * 1.28, b * 1.28],
      radius,
      angle,
      stretch,
      0.035,
      1
    );

    // Release it into the fluid after the initial rounded moment.
    delayedSplats.current.push(window.setTimeout(() => {
      splatRef.current?.(
        x,
        y,
        dx,
        dy,
        [0, 0, 0],
        radius * 1.04,
        angle,
        stretch,
        1,
        0
      );
    }, 1));

    // Small same-colour droplets. They are round/organic rather than
    // directional flick-lines, so the whole event initially reads as
    // wet paint before the fluid carries it away.
    const secondaryCount =
      intensity > 0.72 ? 3 :
      intensity > 0.35 ? 2 :
      1;

    for (let i = 0; i < secondaryCount; i++) {
      const dropAngle = Math.random() * Math.PI * 2;
      const distance = 0.009 + Math.random() * (0.020 + intensity * 0.030);

      const sx = x + Math.cos(dropAngle) * distance;
      const sy = y + Math.sin(dropAngle) * distance;

      const dropForce = force * (0.04 + Math.random() * 0.12);
      const dropRadius = radius * (0.15 + Math.random() * 0.27);

      const dropDx = Math.cos(dropAngle) * dropForce;
      const dropDy = Math.sin(dropAngle) * dropForce;
      const dropStretch = 0.98 + Math.random() * 0.06;

      splatRef.current?.(
        sx,
        sy,
        dropDx,
        dropDy,
        [r * 1.12, g * 1.12, b * 1.12],
        dropRadius,
        dropAngle,
        dropStretch,
        0.03,
        1
      );

      delayedSplats.current.push(window.setTimeout(() => {
        splatRef.current?.(
          sx,
          sy,
          dropDx,
          dropDy,
          [0, 0, 0],
          dropRadius,
          dropAngle,
          dropStretch,
          1,
          0
        );
      }, 1));
    }
  }

  // ===================================================
  // UI DISPLAY
  // ===================================================

  return (
    <main
      style={{
        width: "100vw",
        height: "100vh",
        position: "relative",
        overflow: "hidden",
        background: "#0b1015",
        color: "#f4f5f5",
        fontFamily: '"DM Mono", "Courier New", monospace',
      }}
    >
      <canvas
        ref={canvasRef}
        style={{
          width: "100%",
          height: "100%",
          display: "block",
        }}
      />

      {glError && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 24,
            textAlign: "center",
            fontFamily: "monospace",
            color: "#ffffff",
            background: "#0b1015",
          }}
        >
          {glError}
        </div>
      )}

      {/* Top-left identity */}
      <div
        style={{
          position: "absolute",
          top: 20,
          left: 20,
          display: "flex",
          alignItems: "stretch",
          gap: 18,
          pointerEvents: "none",
        }}
      >
        <div
          style={{
            width: 2,
            background: "rgba(113, 255, 146, 0.85)",
          }}
        />
        <div>
          <div
            style={{
              fontSize: 15,
              lineHeight: 1.2,
              letterSpacing: "0.02em",
            }}
          >
            PIANO PAINT
          </div>
          <div
            style={{
              marginTop: 8,
              fontSize: 11,
              lineHeight: 1.55,
              color: "rgba(255,255,255,0.72)",
            }}
          >
            play,
            <br />
            the paper is listening ..
          </div>
        </div>
      </div>

      {/* MIDI connection */}
      <div
        style={{
          position: "absolute",
          top: 20,
          right: 20,
          padding: "10px 14px",
          borderRadius: 8,
          background: "rgba(9, 25, 31, 0.82)",
          border: "1px solid rgba(83, 240, 137, 0.18)",
          color: "#62e98a",
          fontSize: 11,
          letterSpacing: "0.04em",
          backdropFilter: "blur(12px)",
          pointerEvents: "none",
        }}
      >
        <span style={{ marginRight: 8 }}>●</span>
        {midiStatus.startsWith("Connected") ? "MIDI CONNECTED" : midiStatus}
      </div>

      <div
        style={{
          position: "absolute",
          bottom: 18,
          right: 20,
          width: 40,
          height: 40,
          borderRadius: "50%",
          display: "grid",
          placeItems: "center",
          border: "1px solid rgba(255,255,255,0.20)",
          background: "rgba(10,15,20,0.72)",
          color: "rgba(255,255,255,0.90)",
          fontSize: 16,
          pointerEvents: "none",
        }}
      >
        N
      </div>
    </main>
  );
}

