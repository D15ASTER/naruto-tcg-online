// WebGL 1 GLSL fire & burn shader for the Defeat Burn finisher (with Canvas 2D fallback).
// Sweeps a roaring Naruto-ember flame front across the loser's half of the mini-board,
// leaving a charred cracked obsidian field with glowing magma veins. DPR capped at 1.5.

const VERT_SRC = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

const FRAG_SRC = `
precision mediump float;
varying vec2 v_uv;
uniform float u_time;
uniform float u_progress;
uniform float u_loserTop; // 1.0 = opponent (top half), 0.0 = player (bottom half)
uniform vec3 u_color;    // defeated Leader color
uniform float u_tint;    // 1.0 = tint flames to u_color, 0.0 = default ember

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p *= 2.05;
    a *= 0.5;
  }
  return v;
}

void main() {
  // v_uv.y = 1 at top, 0 at bottom in WebGL
  float halfMask = u_loserTop > 0.5
    ? smoothstep(0.46, 0.53, v_uv.y)
    : smoothstep(0.54, 0.47, v_uv.y);

  if (halfMask < 0.005) {
    gl_FragColor = vec4(0.0);
    return;
  }

  // Sweep coordinate from center divider outward across the loser's half
  float localY = u_loserTop > 0.5
    ? (v_uv.y - 0.5) * 2.0
    : (0.5 - v_uv.y) * 2.0;

  // Turbulent noise for licking flames & jagged burn front
  vec2 flow = vec2(v_uv.x * 5.2, localY * 3.8 - u_time * 2.6);
  float n1 = fbm(flow);
  float n2 = fbm(flow * 2.1 + vec2(3.7, -u_time * 3.8));
  float turb = n1 * 0.68 + n2 * 0.32;

  // Sweep progress: 0..0.62 advances fire across the half, 0.62..0.85 holds charred glow, 0.85..1 fades
  float sweep = smoothstep(0.0, 0.60, u_progress) * 1.38;
  float front = sweep - localY + (turb - 0.45) * 0.52;

  float fadeOut = 1.0 - smoothstep(0.84, 1.0, u_progress);

  // Unburned area stays transparent
  if (front < 0.0) {
    gl_FragColor = vec4(0.0);
    return;
  }

  // Leading flame edge (white-hot -> gold -> Naruto ember -> deep crimson)
  float flameBand = exp(-front * 5.2);
  float midFlame = smoothstep(0.0, 0.12, front) * exp(-front * 2.4);

  // Charred cracked surface behind the flame front
  float crackNoise = abs(fbm(vec2(v_uv.x * 11.0, localY * 9.0)) - 0.5);
  float cracks = smoothstep(0.055, 0.008, crackNoise) * (0.45 + 0.55 * sin(u_time * 4.5 + n1 * 6.0));

  vec3 veinCol = mix(vec3(0.92, 0.36, 0.04), u_color, u_tint);
  vec3 charCol = vec3(0.04, 0.03, 0.035) + veinCol * cracks * 0.85;
  vec3 emberCol = mix(vec3(0.91, 0.42, 0.05), u_color, u_tint);   // #e86a0c or Leader color
  vec3 hotCol = mix(vec3(1.0, 0.86, 0.45), mix(u_color, vec3(1.0), 0.55), u_tint); // core

  vec3 col = mix(charCol, emberCol, clamp(midFlame * 1.4, 0.0, 1.0));
  col = mix(col, hotCol, clamp(flameBand * 1.25, 0.0, 1.0));

  float alpha = smoothstep(0.0, 0.08, front) * 0.90 * halfMask * fadeOut;
  gl_FragColor = vec4(col, alpha);
}
`;

// Defeated Leader colors: Red uses deep crimson, never the pink-magenta --red frame.
const BURN_COLORS: Record<string, [number, number, number]> = {
  red: [200 / 255, 30 / 255, 30 / 255],
  blue: [1 / 255, 206 / 255, 235 / 255],
  green: [25 / 255, 155 / 255, 140 / 255],
};

export class DefeatBurnController {
  private canvas: HTMLCanvasElement;
  private gl: WebGLRenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private buffer: WebGLBuffer | null = null;
  private uTime: WebGLUniformLocation | null = null;
  private uProgress: WebGLUniformLocation | null = null;
  private uLoserTop: WebGLUniformLocation | null = null;
  private uColor: WebGLUniformLocation | null = null;
  private uTint: WebGLUniformLocation | null = null;
  private raf = 0;
  private cancelled = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.initGl();
  }

  private initGl(): void {
    try {
      const gl = this.canvas.getContext('webgl', {
        alpha: true,
        antialias: false,
        premultipliedAlpha: false,
        preserveDrawingBuffer: false,
      });
      if (!gl) return;

      const vs = gl.createShader(gl.VERTEX_SHADER);
      const fs = gl.createShader(gl.FRAGMENT_SHADER);
      if (!vs || !fs) return;

      gl.shaderSource(vs, VERT_SRC);
      gl.compileShader(vs);
      if (!gl.getShaderParameter(vs, gl.COMPILE_STATUS)) return;

      gl.shaderSource(fs, FRAG_SRC);
      gl.compileShader(fs);
      if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) return;

      const prog = gl.createProgram();
      if (!prog) return;
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;

      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
        gl.STATIC_DRAW,
      );

      this.gl = gl;
      this.program = prog;
      this.buffer = buf;
      this.uTime = gl.getUniformLocation(prog, 'u_time');
      this.uProgress = gl.getUniformLocation(prog, 'u_progress');
      this.uLoserTop = gl.getUniformLocation(prog, 'u_loserTop');
      this.uColor = gl.getUniformLocation(prog, 'u_color');
      this.uTint = gl.getUniformLocation(prog, 'u_tint');
    } catch {
      this.gl = null;
    }
  }

  private resize(): { w: number; h: number; dpr: number } {
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const bw = Math.round(w * dpr);
    const bh = Math.round(h * dpr);
    if (this.canvas.width !== bw || this.canvas.height !== bh) {
      this.canvas.width = bw;
      this.canvas.height = bh;
    }
    return { w, h, dpr };
  }

  public start(loserHalf: 'top' | 'bottom', durationMs: number, color?: string | null, onDone?: () => void): void {
    this.stop();
    this.cancelled = false;
    const { w, h, dpr } = this.resize();
    const start = performance.now();

    if (this.gl && this.program && this.buffer) {
      const gl = this.gl;
      const prog = this.program;
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      gl.useProgram(prog);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
      const aPos = gl.getAttribLocation(prog, 'a_pos');
      gl.enableVertexAttribArray(aPos);
      gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

      const frame = (now: number) => {
        if (this.cancelled) return;
        const t = Math.min(1, (now - start) / Math.max(1, durationMs));
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.uniform1f(this.uTime, (now - start) / 1000);
        gl.uniform1f(this.uProgress, t);
        gl.uniform1f(this.uLoserTop, loserHalf === 'top' ? 1.0 : 0.0);
        const rgb = BURN_COLORS[color ?? ''];
        gl.uniform3f(this.uColor, ...(rgb ?? [0.91, 0.42, 0.05]));
        gl.uniform1f(this.uTint, rgb ? 1.0 : 0.0);
        gl.drawArrays(gl.TRIANGLES, 0, 6);

        if (t < 1) {
          this.raf = requestAnimationFrame(frame);
        } else {
          gl.clear(gl.COLOR_BUFFER_BIT);
          onDone?.();
        }
      };
      this.raf = requestAnimationFrame(frame);
      return;
    }

    // Fallback Canvas 2D flame front when WebGL is unavailable
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const frame2d = (now: number) => {
      if (this.cancelled) return;
      const t = Math.min(1, (now - start) / Math.max(1, durationMs));
      ctx.clearRect(0, 0, w, h);

      const halfH = h * 0.5;
      const y0 = loserHalf === 'top' ? 0 : halfH;
      const sweep = Math.min(1, t / 0.58);
      const fade = t > 0.84 ? Math.max(0, 1 - (t - 0.84) / 0.16) : 1;

      ctx.save();
      ctx.beginPath();
      ctx.rect(0, y0, w, halfH);
      ctx.clip();

      const frontY = loserHalf === 'top'
        ? halfH - halfH * sweep
        : halfH + halfH * sweep;

      // Charred surface behind the flame front
      ctx.fillStyle = `rgba(12, 9, 10, ${(0.82 * fade).toFixed(3)})`;
      if (loserHalf === 'top') {
        ctx.fillRect(0, frontY, w, halfH - frontY);
      } else {
        ctx.fillRect(0, halfH, w, frontY - halfH);
      }

      // Glowing ember flame band at the advancing front
      const rgb = BURN_COLORS[color ?? ''];
      const [cr, cg, cb] = rgb ? rgb.map((v) => Math.round(v * 255)) : [232, 106, 12];
      const bandGrad = ctx.createLinearGradient(0, frontY - 34, 0, frontY + 34);
      bandGrad.addColorStop(0, `rgba(${cr}, ${cg}, ${cb}, 0)`);
      bandGrad.addColorStop(0.45, `rgba(${cr}, ${cg}, ${cb}, ${(0.92 * fade).toFixed(3)})`);
      bandGrad.addColorStop(0.55, rgb ? `rgba(${Math.round(cr + (255 - cr) * 0.55)}, ${Math.round(cg + (255 - cg) * 0.55)}, ${Math.round(cb + (255 - cb) * 0.55)}, ${(0.95 * fade).toFixed(3)})` : `rgba(255, 224, 130, ${(0.95 * fade).toFixed(3)})`);
      bandGrad.addColorStop(1, rgb ? `rgba(${cr}, ${cg}, ${cb}, 0)` : 'rgba(180, 40, 8, 0)');
      ctx.fillStyle = bandGrad;
      ctx.fillRect(0, frontY - 34, w, 68);

      ctx.restore();

      if (t < 1) {
        this.raf = requestAnimationFrame(frame2d);
      } else {
        ctx.clearRect(0, 0, w, h);
        onDone?.();
      }
    };
    this.raf = requestAnimationFrame(frame2d);
  }

  public stop(): void {
    this.cancelled = true;
    cancelAnimationFrame(this.raf);
    if (this.gl) {
      this.gl.clearColor(0, 0, 0, 0);
      this.gl.clear(this.gl.COLOR_BUFFER_BIT);
    } else {
      const ctx = this.canvas.getContext('2d');
      ctx?.clearRect(0, 0, this.canvas.width, this.canvas.height);
    }
  }

  public dispose(): void {
    this.stop();
    if (this.gl) {
      if (this.buffer) this.gl.deleteBuffer(this.buffer);
      if (this.program) this.gl.deleteProgram(this.program);
      this.gl = null;
      this.program = null;
      this.buffer = null;
    }
  }
}
