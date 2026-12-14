/** Tiny full-screen fragment-shader runner (raw WebGL, no library). Returns null when WebGL is unavailable. */
export function glQuad(canvas, frag, { alpha = true } = {}) {
  const gl = canvas.getContext('webgl', { alpha, premultipliedAlpha: true, antialias: false });
  if (!gl) return null;
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null; };
  const vs = sh(gl.VERTEX_SHADER, 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }');
  const fs = sh(gl.FRAGMENT_SHADER, frag);
  if (!vs || !fs) return null;
  const pr = gl.createProgram(); gl.attachShader(pr, vs); gl.attachShader(pr, fs); gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return null;
  gl.useProgram(pr);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const cache = {};
  const u = (name) => (name in cache ? cache[name] : (cache[name] = gl.getUniformLocation(pr, name)));
  return {
    gl, u,
    size(w, h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); },
    draw() { gl.drawArrays(gl.TRIANGLES, 0, 3); },
    destroy() { gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}

export const NOISE = `
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0)), f.x), f.y); }
float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + 17.1; a *= 0.5; } return v; }
float stars(vec2 p, float d){ vec2 i = floor(p), f = fract(p) - 0.5; float h = hash(i);
  if (h < d) return 0.0; vec2 o = vec2(hash(i + 3.1), hash(i + 7.7)) - 0.5; return smoothstep(0.09, 0.0, length(f - o * 0.7)); }
`;
