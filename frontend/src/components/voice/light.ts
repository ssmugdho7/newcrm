/**
 * Voice commands, part 13: the light. A ball of moving colour and a glow along the edge of the
 * window show at a glance whether the CRM listens, thinks or speaks. The graphics chip draws them
 * (WebGL), so the page under it stays fast. Where that is not possible the stylesheet draws a plain
 * ball in its place, see `flat`.
 */
export type Phase = "starting" | "listening" | "hearing" | "thinking" | "speaking" | "paused" | "off";
/** "ask": it needs something from the person. "done": it just did what was asked. */
export type Mood = "calm" | "ask" | "done";

const NOISE = `
precision highp float;
float grain(vec2 p) { p = fract(p * vec2(127.13, 311.71)); p += dot(p, p + 34.27); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * f * (f * (f * 6. - 15.) + 10.);
  return mix(mix(grain(i), grain(i + vec2(1., 0.)), f.x), mix(grain(i + vec2(0., 1.)), grain(i + vec2(1., 1.)), f.x), f.y);
}
float cloud(vec2 p) {
  float sum = 0., part = .6;
  for (int i = 0; i < 3; i++) { sum += part * noise(p); p = mat2(1.5, 1.1, -1.1, 1.5) * p + 3.1; part *= .33; }
  return sum;
}`;

/** The ball has radius 1 in a picture that goes from -2 to 2: the rest is for its halo. */
const BALL = `${NOISE}
uniform vec2 size;
uniform float time, spin, level, glow;
uniform vec3 deep, tone, pale;
mat2 around(float a) { return mat2(cos(a), -sin(a), sin(a), cos(a)); }
void main() {
  vec2 p = (gl_FragCoord.xy / size * 2. - 1.) * 2.;
  float far = length(p);
  float angle = atan(p.y, p.x);
  float rim = 1. + level * .075 * (noise(vec2(cos(angle), sin(angle)) * 1.7 + time * 1.5) - .5);
  float r = far / rim;
  float z = sqrt(max(0., 1. - r * r));
  // A whirl of mist: the closer to the middle, the further it has turned.
  float arm = angle + spin + 1.7 * log(r + .5);
  vec2 q = around(spin * .6 + 1.5 * exp(-r * 1.7)) * p;
  vec2 drift = vec2(cloud(q * 1.15 + time * .14), cloud(q * 1.15 + 7.3 - time * .12)) - .43;
  float mist = cloud(q * 1.35 + drift * 2.6 + 2.);
  // In the very middle the arms would meet in a point, so there it is only mist.
  float open = smoothstep(.0, .62, r);
  vec2 way = vec2(cos(arm), sin(arm));
  float silk = mix(mist, cloud(way * 1.25 + vec2(r * 2.7, -r * 1.3) + drift * 1.5 - time * .06), open);
  float fine = mix(.43, cloud(way * 3. + vec2(r * 6.5, r * 2.) + drift * 2.4), open);
  // The light side floats on top, and sways.
  vec2 up = around(sin(spin * .37) * .75 + drift.x * 1.2) * p;
  float white = .36 + up.y * .5 + (silk - .43) * 1.7 + (mist - .43) * 1.15 + level * .16;
  white = smoothstep(.2, 1., white) + (fine - .4) * .34 * smoothstep(.12, .6, white) * (1. - smoothstep(.8, 1.05, white));
  vec3 body = mix(tone, deep, .5 * smoothstep(.2, 1.1, r - up.y * .55) + .16 * (1. - silk));
  body = mix(body, pale, clamp(white, 0., 1.) * .94);
  // Round: a little darker where it turns away, a little light where the lamp is.
  body = mix(body, mix(tone, deep, .35), .34 * smoothstep(.72, 1., r) * (1. - smoothstep(-.2, .8, up.y)));
  body = mix(body, pale, .28 * pow(max(dot(normalize(vec3(p, z * 1.2 + .001)), normalize(vec3(-.34, .62, .7))), 0.), 5.));
  float solid = 1. - smoothstep(.93, 1.035, r);
  float halo = exp(-max(r - 1., 0.) * (3.4 - level * 1.4)) * (.32 + level * .36) * glow * (1. - smoothstep(1.3, 2., far));
  float a = solid + (1. - solid) * halo;
  gl_FragColor = vec4(mix(tone, body, solid) * a, a);
}`;

/** The glow is wider and brighter in some places, and those places wander along the edge. */
const EDGE = `${NOISE}
uniform vec2 size;
uniform float time, level, glow, scale;
uniform vec3 tone, pale;
void main() {
  vec2 at = gl_FragCoord.xy / scale, middle = size / scale * .5;
  vec2 d = abs(at - middle) - middle + 16.;
  float inside = max(0., 16. - length(max(d, 0.)) - min(max(d.x, d.y), 0.));
  float wander = noise(at * .005 + vec2(time * .24, -time * .17)) * .62 + noise(at * .012 - time * .3) * .38;
  float wide = (9. + 25. * wander) * (.8 + level * .8);
  float a = (exp(-inside / wide) * (.42 + .28 * level) + exp(-inside / 3.) * .16) * glow;
  gl_FragColor = vec4(mix(tone, pale, .25 * wander) * a, a);
}`;

const CORNERS = `attribute vec2 at; void main() { gl_Position = vec4(at, 0., 1.); }`;

type Uniforms = Record<string, number | readonly number[]>;
/** One picture that covers its whole canvas. Null when this computer cannot draw it. */
function picture(canvas: HTMLCanvasElement, code: string) {
  const gl = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: "low-power" });
  if (!gl) return null;
  const build = () => {
    const program = gl.createProgram();
    for (const [type, source] of [
      [gl.VERTEX_SHADER, CORNERS],
      [gl.FRAGMENT_SHADER, code],
    ] as const) {
      const shader = gl.createShader(type);
      if (!shader) return null;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const at = gl.getAttribLocation(program, "at");
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    return program;
  };
  let program = build();
  if (!program) return null;
  let places = new Map<string, WebGLUniformLocation | null>();
  // A computer that wakes up may have forgotten the picture.
  const lost = (e: Event) => e.preventDefault();
  const again = () => {
    program = build();
    places = new Map();
  };
  canvas.addEventListener("webglcontextlost", lost);
  canvas.addEventListener("webglcontextrestored", again);
  return {
    draw(width: number, height: number, uniforms: Uniforms) {
      if (!program || gl.isContextLost()) return;
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      gl.viewport(0, 0, width, height);
      for (const [name, value] of Object.entries({ ...uniforms, size: [width, height] })) {
        if (!places.has(name)) places.set(name, gl.getUniformLocation(program, name));
        const place = places.get(name)!;
        if (typeof value === "number") gl.uniform1f(place, value);
        else if (value.length === 2) gl.uniform2f(place, value[0]!, value[1]!);
        else gl.uniform3f(place, value[0]!, value[1]!, value[2]!);
      }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    end() {
      canvas.removeEventListener("webglcontextlost", lost);
      canvas.removeEventListener("webglcontextrestored", again);
      // A page may only have a few of these. This one is given back, unless its canvas is still in use.
      window.setTimeout(() => canvas.isConnected || gl.getExtension("WEBGL_lose_context")?.loseContext(), 400);
    },
  };
}

type Colour = [number, number, number];
type Colours = { deep: Colour; tone: Colour; pale: Colour };
const TONES = ["deep", "tone", "pale"] as const;
/** The colours of this company, from the stylesheet: `--v-glow-tone`, `--v-ask-deep` and so on. Any way of writing a colour works. */
function coloursOf(root: HTMLElement): Record<"glow" | "ask" | "done" | "off", Colours> {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const pen = canvas.getContext("2d", { willReadFrequently: true });
  const probe = document.createElement("i");
  probe.hidden = true;
  root.append(probe);
  const read = (name: string): Colour => {
    probe.style.color = `var(${name})`;
    if (!pen) return [0.3, 0.45, 0.8];
    pen.fillStyle = getComputedStyle(probe).color;
    pen.fillRect(0, 0, 1, 1);
    const [r = 0, g = 0, b = 0] = pen.getImageData(0, 0, 1, 1).data;
    return [r / 255, g / 255, b / 255];
  };
  const all = (mood: string) => Object.fromEntries(TONES.map((tone) => [tone, read(`--v-${mood}-${tone}`)])) as Colours;
  const out = { glow: all("glow"), ask: all("ask"), done: all("done"), off: all("off") };
  probe.remove();
  return out;
}

/** How bright the glow is, how fast the ball turns, and how much it breathes, in each phase. */
const LIFE: Record<Phase, { glow: number; turn: number; breath: number }> = {
  starting: { glow: 0.55, turn: 0.9, breath: 0.12 },
  listening: { glow: 0.8, turn: 0.35, breath: 0.1 },
  hearing: { glow: 1, turn: 0.7, breath: 0.08 },
  thinking: { glow: 0.85, turn: 2.6, breath: 0.16 },
  speaking: { glow: 1, turn: 0.8, breath: 0.1 },
  paused: { glow: 0, turn: 0.08, breath: 0 },
  off: { glow: 0, turn: 0.08, breath: 0 },
};

const near = (now: number, goal: number, speed: number, dt: number) => goal + (now - goal) * Math.exp(-speed * dt);
type Spot = { x: number; y: number; size: number };
const spotOf = (r: DOMRect): Spot => ({ x: r.left + r.width / 2, y: r.top + r.height / 2, size: Math.min(r.width, r.height) });

/** The ball is drawn for this size (CSS pixels) and made smaller from there. */
const LARGEST = 148;
/** At a box: how big the ball is, and how long it stays. */
const VISIT = { size: 26, time: 420, most: 5 };

export class Light {
  /** No graphics chip to draw with: the stylesheet does it. */
  readonly flat: boolean;
  private ball: ReturnType<typeof picture>;
  private edge: ReturnType<typeof picture>;
  private readonly still = window.matchMedia("(prefers-reduced-motion: reduce)");
  private readonly watch: MutationObserver;
  private colours: ReturnType<typeof coloursOf>;
  private now: Colours;
  private phase: Phase = "starting";
  private mood: Mood = "calm";
  private target = 0;
  private loud = 0;
  private glow = 0;
  private turn = 0.4;
  private spin = Math.random() * 6;
  private time = Math.random() * 50;
  private home: HTMLElement | null = null;
  private at: (Spot & { vx: number; vy: number; vs: number }) | null = null;
  private visits: Array<{ el: HTMLElement; until: number }> = [];
  private frame = 0;
  private count = 0;
  private last = 0;
  private slow = 0;
  private detail = 1;

  constructor(
    private readonly root: HTMLElement,
    private readonly ballCanvas: HTMLCanvasElement,
    private readonly edgeCanvas: HTMLCanvasElement,
    /** The ball starts here: the button that was pressed. */
    from?: DOMRect | null,
  ) {
    this.ball = picture(ballCanvas, BALL);
    this.edge = this.ball && picture(edgeCanvas, EDGE);
    this.flat = !this.ball;
    this.colours = coloursOf(root);
    this.now = structuredClone(this.colours.glow);
    if (from) this.at = { ...spotOf(from), vx: 0, vy: 0, vs: 0 };
    // Light and dark mode.
    this.watch = new MutationObserver(this.repaint);
    this.watch.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "style", "data-theme"] });
    window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", this.repaint);
    this.still.addEventListener("change", this.wake);
    window.addEventListener("resize", this.wake);
    this.frame = requestAnimationFrame(this.step);
  }

  private repaint = () => {
    this.colours = coloursOf(this.root);
    this.wake();
  };
  /** With reduced motion nothing moves by itself: one new picture when something changed. */
  private wake = () => {
    if (!this.frame) this.frame = requestAnimationFrame(this.step);
  };

  set(phase: Phase, mood: Mood) {
    this.phase = phase;
    this.mood = mood;
    this.wake();
  }
  /** How loud it is now, 0 to 1. */
  level(loud: number) {
    this.target = Math.max(0, Math.min(1, loud));
  }
  /** One syllable: up at once, and slowly down again. */
  beat(loud: number) {
    this.loud = Math.max(this.loud, loud);
  }
  /** The ball takes the place and the size of this element, and follows it. */
  live(home: HTMLElement | null) {
    this.home = home;
    this.wake();
  }
  /** Fly to a box that is being filled in, and back. */
  visit(el: HTMLElement) {
    if (this.still.matches) return;
    this.visits = [...this.visits.filter((v) => v.el !== el), { el, until: 0 }].slice(-VISIT.most);
  }

  private goal(now: number): Spot | null {
    for (;;) {
      const next = this.visits[0];
      if (!next) break;
      const r = next.el.isConnected ? next.el.getBoundingClientRect() : null;
      const seen = r && r.width > 0 && r.bottom > 0 && r.top < window.innerHeight;
      // Many boxes at once: a shorter look at each.
      if (!next.until) next.until = now + VISIT.time / Math.sqrt(this.visits.length);
      if (seen && now < next.until) return { x: r.left + Math.min(r.width * 0.5, 10), y: r.top + Math.min(r.height * 0.5, 22), size: VISIT.size };
      this.visits.shift();
    }
    const r = this.home?.isConnected ? this.home.getBoundingClientRect() : null;
    return r?.width ? spotOf(r) : null;
  }

  private move(goal: Spot, dt: number) {
    if (!this.at || this.still.matches) this.at = { ...goal, vx: 0, vy: 0, vs: 0 };
    const at = this.at;
    // A spring, in small steps so that it stays calm on a slow computer.
    for (let left = Math.min(dt, 0.1); left > 0; left -= 1 / 120) {
      const t = Math.min(left, 1 / 120);
      at.vx += ((goal.x - at.x) * 210 - at.vx * 25) * t;
      at.vy += ((goal.y - at.y) * 210 - at.vy * 25) * t;
      at.vs += ((goal.size - at.size) * 210 - at.vs * 25) * t;
      at.x += at.vx * t;
      at.y += at.vy * t;
      at.size += at.vs * t;
    }
    const s = Math.max(0.02, at.size / LARGEST) * (1 + this.loud * 0.07);
    this.ballCanvas.style.transform = `translate3d(${(at.x - LARGEST).toFixed(2)}px, ${(at.y - LARGEST).toFixed(2)}px, 0) scale(${s.toFixed(4)})`;
  }

  private step = (ms: number) => {
    const still = this.still.matches;
    const dt = this.last ? Math.min(0.1, (ms - this.last) / 1000) : 1 / 60;
    this.last = ms;
    this.frame = still ? 0 : requestAnimationFrame(this.step);
    this.count++;
    // A computer that cannot keep up gets a coarser picture. Nobody sees the difference in a cloud.
    this.slow = near(this.slow, dt > 0.03 ? 1 : 0, 1, dt);
    if (this.slow > 0.6 && this.detail > 0.4 && this.count > 60) {
      this.detail *= 0.7;
      this.slow = 0;
    }

    const life = LIFE[this.phase];
    const breath = life.breath * (0.5 + 0.5 * Math.sin(this.time * (this.phase === "thinking" ? 3.2 : 1.7)));
    const goal = Math.max(this.target, breath);
    // Up at once, down slowly: that is how a voice looks.
    this.loud = still ? 0.12 : near(this.loud, goal, goal > this.loud ? 26 : 5, dt);
    this.glow = still ? life.glow : near(this.glow, life.glow, 5, dt);
    this.turn = near(this.turn, life.turn + this.loud * 1.4, 3, dt);
    this.spin += this.turn * dt;
    this.time += dt * (0.8 + this.loud);
    const wanted = this.colours[this.phase === "paused" || this.phase === "off" ? "off" : this.mood === "calm" ? "glow" : this.mood];
    for (const tone of TONES) this.now[tone] = this.now[tone].map((v, i) => (still ? wanted[tone][i]! : near(v, wanted[tone][i]!, 9, dt))) as Colour;

    const spot = this.goal(ms);
    if (spot) this.move(spot, dt);
    this.ballCanvas.style.opacity = spot ? "1" : "0";
    if (this.ball && spot) {
      const size = Math.min(LARGEST, Math.max(40, this.at?.size ?? LARGEST));
      // A few fixed sizes: making the canvas new for every step of a movement would cost more than it saves.
      const pixels = Math.ceil((size * 2 * Math.min(2, window.devicePixelRatio || 1) * this.detail) / 96) * 96;
      this.ball.draw(pixels, pixels, { ...this.now, time: this.time, spin: this.spin, level: this.loud, glow: 0.35 + this.glow * 0.65 });
    }
    if (this.edge && (this.count % 2 === 0 || still)) {
      const scale = 0.35 * this.detail;
      this.edgeCanvas.style.opacity = this.glow > 0.01 ? "1" : "0";
      if (this.glow > 0.01)
        this.edge.draw(Math.max(2, Math.round(window.innerWidth * scale)), Math.max(2, Math.round(window.innerHeight * scale)), {
          tone: this.now.tone,
          pale: this.now.pale,
          time: this.time,
          level: this.loud,
          glow: this.glow,
          scale,
        });
    }
  };

  end() {
    cancelAnimationFrame(this.frame);
    this.watch.disconnect();
    window.matchMedia("(prefers-color-scheme: dark)").removeEventListener("change", this.repaint);
    this.still.removeEventListener("change", this.wake);
    window.removeEventListener("resize", this.wake);
    this.ball?.end();
    this.edge?.end();
  }
}
