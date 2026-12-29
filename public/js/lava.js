// ---------- The Lava lamp theme's colour ----------
function pickLava(hex, changing) {
  lavaPicked = hex;
  lavaSince = changing ? Date.now() : 0;
  try {
    localStorage.setItem('lava', hex);
    if (lavaSince) localStorage.setItem('lavaSince', lavaSince); else localStorage.removeItem('lavaSince');
  } catch {}
  setLava(lavaNow());
  $('lavaChange').setAttribute('aria-pressed', !!lavaSince);
  showTheme();
}
const showLavaColour = colourPicker($('lavaColour'), { get: lavaNow, set: hex => pickLava(hex, !!lavaSince) });
function toggleLavaChange() {
  pickLava(lavaNow(), !lavaSince);
  showLavaColour();
}
$('lavaChange').setAttribute('aria-pressed', !!lavaSince);
setInterval(() => {
  if (!lavaSince || document.hidden || document.documentElement.dataset.look !== 'lava') return;
  setLava(lavaNow());
  $('themeColor').content = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
  if (stillPicture.matches) drawLava();
}, 1000);

// ---------- The lava: blobs that rise and sink, drawn by the graphics card at half size, 30 times a second ----------
const LAVA_DRAW = `precision highp float;
uniform vec2 size; uniform vec3 blobs[10]; uniform vec3 back, low, high; uniform float light;
void main() {
  vec2 p = gl_FragCoord.xy / size.y;
  float heat = .10 / (p.y * 9. + .16) + .07 / ((1. - p.y) * 9. + .16);
  for (int i = 0; i < 10; i++) { vec2 d = p - blobs[i].xy; d.y *= .86; heat += blobs[i].z * blobs[i].z / (dot(d, d) + .0004); }
  vec3 lava = mix(low, high, smoothstep(0., 1., p.y));
  float body = smoothstep(.94, 1.06, heat), deep = smoothstep(0., 2.4, log(max(heat, 1.)));
  vec3 glow = back + (lava - back) * smoothstep(.15, 1., heat) * mix(.42, .3, light);
  vec3 c = mix(glow, mix(lava * mix(.8, .95, light), lava + (1. - lava) * .14, deep), body);
  c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 160.;
  gl_FragColor = vec4(c, 1.);
}`;
const lava = { canvas: null, gl: null, at: {}, last: 0, frame: 0, start: Math.random() * 10000 };
const stillPicture = matchMedia('(prefers-reduced-motion: reduce)');

function startLava() {
  if (!lava.canvas) {
    lava.canvas = document.createElement('canvas');
    lava.canvas.id = 'lava';
    lava.canvas.setAttribute('aria-hidden', 'true');
    document.body.prepend(lava.canvas);
    lava.canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); lava.gl = null; lava.canvas.hidden = true; });
    lava.canvas.addEventListener('webglcontextrestored', () => { setUpLava(); drawLava(); });
    setUpLava();
  }
  return !!lava.gl;
}
function setUpLava() {
  const gl = lava.canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, powerPreference: 'low-power' });
  const made = gl && gl.createProgram();
  if (made) {
    for (const [type, text] of [[gl.VERTEX_SHADER, 'attribute vec2 at; void main() { gl_Position = vec4(at, 0., 1.); }'], [gl.FRAGMENT_SHADER, LAVA_DRAW]]) {
      const part = gl.createShader(type);
      gl.shaderSource(part, text); gl.compileShader(part); gl.attachShader(made, part);
    }
    gl.linkProgram(made);
  }
  const works = made && gl.getProgramParameter(made, gl.LINK_STATUS);
  lava.gl = works ? gl : null;
  lava.canvas.hidden = !works;
  if (!works) return;
  gl.useProgram(made);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(gl.getAttribLocation(made, 'at'), 2, gl.FLOAT, false, 0, 0);
  for (const name of ['size', 'blobs', 'back', 'low', 'high', 'light']) lava.at[name] = gl.getUniformLocation(made, name);
}

function lavaPicture(now) {
  const { gl, at, canvas } = lava, width = Math.max(1, innerWidth >> 1), height = Math.max(1, innerHeight >> 1), t = now / 1000 + lava.start, wide = width / height;
  if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
  gl.viewport(0, 0, width, height);
  const blobs = Array.from({ length: 10 }, (_, i) => {
    const turn = i * 2.399, up = Math.sin(t / (9 + i * 1.7) + turn * 1.7);
    return [wide * ((i + .5) / 10 + .06 * Math.sin(t / (13 + i) + turn)), .5 + .56 * up, (.062 + .034 * ((i * 7) % 5) / 4) * (1 + .1 * Math.sin(t / 5 + turn)) * Math.min(1, .55 + wide * .3)];
  });
  const css = getComputedStyle(document.documentElement), light = !isDark(), [low, high] = [css.getPropertyValue('--lava2'), css.getPropertyValue('--lava')]
    .map(c => (c.trim()[0] === '#' ? hexToRgb(c.trim()) : c.match(/\d+/g).map(Number)).map(v => v / 255));
  const soft = c => (light ? c.map(v => v + (1 - v) * .38) : c), back = high.map(v => (light ? v + (1 - v) * .84 : v * .09 + .012));
  gl.uniform2f(at.size, width, height);
  gl.uniform3fv(at.blobs, blobs.flat());
  for (const [name, c] of [['back', back], ['low', soft(low)], ['high', soft(high)]]) gl.uniform3fv(at[name], c);
  gl.uniform1f(at.light, light ? 1 : 0);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}
function lavaFrame(now) {
  lava.frame = 0;
  if (document.documentElement.dataset.look !== 'lava' || !lava.gl) return;
  const covered = document.body.classList.contains('fs') && document.body.classList.contains('chatHidden');
  if (!covered && now - lava.last > 30) { lava.last = now; lavaPicture(now); }
  if (!stillPicture.matches) lava.frame = requestAnimationFrame(lavaFrame);
}
function drawLava() {
  if (document.documentElement.dataset.look !== 'lava' || !startLava()) return;
  lava.last = 0;
  if (!lava.frame) lava.frame = requestAnimationFrame(lavaFrame);
}
addEventListener('resize', drawLava);
stillPicture.addEventListener('change', drawLava);
for (const s of SHEETS) s.addEventListener('load', showTheme);
matchMedia('(prefers-color-scheme: light)').addEventListener('change', showTheme);
showTheme();
