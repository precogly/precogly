// Realistic variant. Everything is generated in code: no downloaded textures or models.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { RECIPES, fbm, hash, hex3, lerp, mix3, rng, smooth } from './pixels.js'

const V3 = THREE.Vector3

// ---------- texture generation ----------
const toTex = (c, srgb) => { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t }
const mk = (S) => { const c = document.createElement('canvas'); c.width = c.height = S; return c }
/** A texture from computed pixels, set up like the canvas textures. */
const pixelTex = (data, S, srgb) => { const t = new THREE.DataTexture(data, S, S); t.flipY = true; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t }

const T_ = {}
const once = (k, f) => (T_[k] ??= f())
const ready = new Map()
/** Whether a texture still has to be computed. */
export const needsPixels = (name, color = '') => !(name + color in T_) && !ready.has(name + color)
/** Hands over pixels computed elsewhere, such as in a worker. */
export const givePixels = (name, color, pixels) => { ready.set(name + color, pixels) }
/** A computed texture's maps. Computes them here and now when nobody did before. */
const maps = (name, color = '') => once(name + color, () => {
  const p = ready.get(name + color) ?? RECIPES[name](color); ready.delete(name + color)
  return { map: pixelTex(p.map, p.size, true), normalMap: pixelTex(p.normalMap, p.size), ...(p.roughnessMap && { roughnessMap: pixelTex(p.roughnessMap, p.size) }) }
})
function cards(name, S, draw) { return once(name, () => { const c = mk(S), g = c.getContext('2d'); draw(g, S, rng(name.length * 91)); const t = toTex(c, true); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t }) }
const bladeTex = (sat = 1) => cards(sat === 1 ? 'blades' : 'blade2', 256, (g, S, r) => {
  for (let i = 0; i < 34; i++) { const x = S * (0.14 + r() * 0.72), h = S * (0.42 + r() * 0.54), b = (r() - 0.5) * S * 0.4, w = 3 + r() * 5, q = g.createLinearGradient(0, S, 0, S - h), H = 74 + r() * 22; q.addColorStop(0, `hsl(${H} ${45 * sat}% ${sat === 1 ? 20 : 34}%)`); q.addColorStop(1, `hsl(${H - 8} ${50 * sat}% ${(sat === 1 ? 38 : 66) + r() * 14}%)`); g.fillStyle = q; g.beginPath(); g.moveTo(x - w, S); g.quadraticCurveTo(x + b * 0.2, S - h * 0.6, x + b, S - h); g.quadraticCurveTo(x + b * 0.35 + w, S - h * 0.5, x + w, S); g.fill() }
})
const leafTex = () => cards('leaves', 256, (g, S, r) => {
  for (let i = 0; i < 95; i++) { const a = r() * 7, d = Math.sqrt(r()) * S * 0.4; g.save(); g.translate(S / 2 + Math.cos(a) * d, S / 2 + Math.sin(a) * d); g.rotate(r() * 7); g.fillStyle = `hsl(${82 + r() * 26} ${38 + r() * 18}% ${20 + r() * 24}%)`; g.beginPath(); g.ellipse(0, 0, 14 + r() * 8, 6 + r() * 4, 0, 0, 7); g.fill(); g.restore() }
})
const needleTex = () => cards('needles!', 256, (g, S, r) => {
  g.lineCap = 'round'; for (let i = 0; i < 620; i++) { const t = r(), y = S * (0.04 + t * 0.92), l = S * 0.44 * Math.sin(Math.min(1, t * 1.25) * 2.2) * (0.55 + r() * 0.45), s = r() > 0.5 ? 1 : -1; g.strokeStyle = `hsl(${104 + r() * 24} ${26 + r() * 16}% ${13 + r() * 19}%)`; g.lineWidth = 2 + r() * 2.5; g.beginPath(); g.moveTo(S / 2, y - 8); g.lineTo(S / 2 + s * l, y + l * 0.35); g.stroke() }
})
const puffTex = () => cards('puffpuffpuff', 128, (g, S) => { const im = g.createImageData(S, S); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const u = x / S, v = y / S, d = Math.hypot(u - 0.5, v - 0.5) * 2, a = smooth(1, 0.15, d + (fbm(u, v, 4, 171, 4) - 0.5) * 1.1), L = 190 + (1 - v) * 55; im.data.set([L, L, L, a * 235], (y * S + x) * 4) } g.putImageData(im, 0, 0) })
const flameTex = (color) => once('flame' + color, () => { const c = mk(128), g = c.getContext('2d'), z = hex3(color), im = g.createImageData(128, 128); for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) { const u = x / 128, v = 1 - y / 128, wob = (fbm(u, (y / 128) * 1, 5, 181, 4) - 0.5) * 0.42 * v, w = 0.36 * Math.sin(Math.min(1, v * 1.02 + 0.13) * Math.PI) ** 0.8 * (1.08 - v * 0.62), d = Math.abs(u - 0.5 + wob) / Math.max(w, 0.001), a = smooth(1, 0.62, d) * smooth(1, 0.86, v), core = smooth(0.95, 0.1, d + v * 0.55); im.data.set([...mix3(z, [255, 236, 150], core), a * 255], (y * 128 + x) * 4) } g.putImageData(im, 0, 0); return toTex(c, true) })
const blobTex = () => cards('blob', 128, (g, S) => { const q = g.createRadialGradient(S / 2, S / 2, S * 0.12, S / 2, S / 2, S / 2); q.addColorStop(0, 'rgba(14,16,6,.85)'); q.addColorStop(1, 'rgba(14,16,6,0)'); g.fillStyle = q; g.fillRect(0, 0, S, S) })
const stripTex = () => cards('strip', 64, (g, S) => { const q = g.createLinearGradient(0, 0, 0, S); q.addColorStop(0, 'rgba(14,16,6,0)'); q.addColorStop(0.5, 'rgba(14,16,6,.7)'); q.addColorStop(1, 'rgba(14,16,6,0)'); g.fillStyle = q; g.fillRect(0, 0, S, S) })

// ---------- materials ----------
/** Dirt near the ground and slow color drift in world space, so repeated textures do not look repeated. */
function weather(m, dirt = 0.5, drift = 0.22) {
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <project_vertex>', '#include <project_vertex>\nvec4 wpp=vec4(transformed,1.);\n#ifdef USE_INSTANCING\nwpp=instanceMatrix*wpp;\n#endif\nvWp=(modelMatrix*wpp).xyz;')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;\nfloat h3(vec3 p){return fract(sin(dot(p,vec3(12.9,78.2,37.7)))*43758.5);}\nfloat n3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}')
      .replace('#include <map_fragment>', `#include <map_fragment>\nfloat wn=n3(vWp*.9)*.65+n3(vWp*2.7)*.35; diffuseColor.rgb*=1.+(wn-.5)*${(drift * 2).toFixed(2)}; diffuseColor.rgb*=mix(vec3(${(1 - dirt).toFixed(2)},${(1 - dirt * 0.98).toFixed(2)},${(1 - dirt * 1.08).toFixed(2)}),vec3(1.),smoothstep(-.02,.34+wn*.2,vWp.y));`)
  }
  m.customProgramCacheKey = () => `w${dirt}${drift}`; return m
}
/** Leaves and blades are lit the same from both sides, so no card turns black. */
const card = (o) => { const m = new THREE.MeshStandardMaterial({ roughness: 1, side: THREE.DoubleSide, ...o }); m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0')) }; m.customProgramCacheKey = () => 'card'; return m }
const std = (o) => new THREE.MeshStandardMaterial({ roughness: 1, ...o })
const lazy = (o) => { const c = {}; return new Proxy({}, { get: (_, k) => (c[k] ??= o[k]()) }) }
const byColor = (f) => { const c = new Map(); return (k) => { if (!c.has(k)) c.set(k, f(k)); return c.get(k) } }
const steel = (color, r = 1) => std({ ...maps('metal'), color, metalness: 0.92, roughness: r })
export const M = lazy({
  grass: () => weather(std({ ...maps('ground'), color: '#d8e6b4' }), 0, 0.3),
  stone: () => weather(std({ ...maps('stone'), color: '#fffaf0' }), 0.4, 0.2),
  stoneDark: () => weather(std({ ...maps('stone'), color: '#c9b79c' }), 0.4, 0.2),
  cobble: () => std({ ...maps('cobble'), color: '#fff2dc', polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide }),
  wood: () => weather(std(maps('planks')), 0.3),
  beam: () => weather(std(maps('beam')), 0.25),
  beamDark: () => std({ ...maps('beam'), color: '#a08c78' }),
  plaster: () => weather(std(maps('plaster')), 0.3),
  dark: () => std({ color: '#0d0a08' }),
  iron: () => steel('#5a5c60', 1.35), steel: () => steel('#d5d9de'), brass: () => steel('#c99a45', 1.1), copper: () => steel('#c47a50', 1.1),
  gold: () => std({ ...maps('metal'), color: '#ffc23a', metalness: 1, roughness: 0.75, emissive: '#5a3300', emissiveIntensity: 0.5 }),
  rock: () => weather(std(maps('rock')), 0.45, 0.3),
  mail: () => std({ ...maps('mail'), metalness: 0.8, color: '#c8ccd2' }),
  leather: () => std({ ...maps('cloth'), color: '#5b3a22', roughness: 0.75 }),
  trunk: () => std({ ...maps('bark'), color: '#cdbda8' }),
  blades: () => card({ map: bladeTex(), alphaTest: 0.45, color: '#e2ebc2' }),
  zoneBlades: () => card({ map: bladeTex(0.1), alphaTest: 0.45 }),
  leaves: () => card({ map: leafTex(), alphaTest: 0.5, color: '#eef5d0' }),
  needles: () => card({ map: needleTex(), alphaTest: 0.45, color: '#e4efd8' }),
  glow: () => new THREE.MeshBasicMaterial({ color: '#ffa63a' }),
  blob: () => new THREE.MeshBasicMaterial({ map: blobTex(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }),
  strip: () => new THREE.MeshBasicMaterial({ map: stripTex(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }),
})
export const muted = (c, t = 0.3, to = '#4b4a45') => new THREE.Color(c).lerp(new THREE.Color(to), t)
const slate = byColor((c) => std({ ...maps('slate'), color: muted(c, 0.3) })), cloth = byColor((c) => std({ ...maps('cloth'), color: muted(c, 0.14), side: THREE.DoubleSide })), court = byColor((c) => weather(std(maps('court', c)), 0, 0.3)), paint = byColor((c) => std({ ...maps('paint'), color: muted(c, 0.12) }))
const puff = lazy({ m: () => new THREE.SpriteMaterial({ map: puffTex(), transparent: true, depthWrite: false, opacity: 0.6 }) })

/** Sky light, sun and tone mapping. */
export function setup(renderer, scene) {
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0
  const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d'), q = g.createLinearGradient(0, 0, 0, 256)
  ;[[0, '#5f93cf'], [0.42, '#c3d9ec'], [0.5, '#f2ead8'], [0.51, '#6f7d44'], [1, '#3f4a26']].forEach(([a, b]) => q.addColorStop(a, b)); g.fillStyle = q; g.fillRect(0, 0, 512, 256)
  const s = g.createRadialGradient(170, 62, 2, 170, 62, 60); s.addColorStop(0, '#fffdf0'); s.addColorStop(0.25, 'rgba(255,246,214,.9)'); s.addColorStop(1, 'rgba(255,240,200,0)'); g.fillStyle = s; g.fillRect(0, 0, 512, 128)
  const t = new THREE.CanvasTexture(c); t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace
  const p = new THREE.PMREMGenerator(renderer); scene.environment = p.fromEquirectangular(t).texture; scene.environmentIntensity = 0.62
  return { hemi: 0.18, sun: 3.9, sunColor: '#ffe7bf' }
}

// ---------- geometry helpers ----------
export function worldUV(geo, scale = 0.5, turn = false) {
  const g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position, uv = new Float32Array(p.count * 2), a = new V3(), b = new V3(), c = new V3(), n = new V3()
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2); n.copy(b).sub(a).cross(c.clone().sub(a)); n.set(Math.abs(n.x), Math.abs(n.y), Math.abs(n.z))
    ;[a, b, c].forEach((v, k) => { let U, W; if (n.y >= n.x && n.y >= n.z) { U = v.x; W = v.z } else if (n.x > n.z) { U = v.z; W = v.y } else { U = v.x; W = v.y } uv[(i + k) * 2] = (turn ? W : U) * scale; uv[(i + k) * 2 + 1] = (turn ? U : W) * scale })
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g
}
function mesh(geo, mat, x = 0, y = 0, z = 0, r) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); if (r) m.rotation.set(...r); m.castShadow = m.receiveShadow = true; return m }
/** Box with worn edges; the wood grain follows its longest side. */
function box(w, h, d, mat, x, y, z, r, bev = 0.012) { const g = new RoundedBoxGeometry(w, h, d, 1, Math.min(bev, w / 3, h / 3, d / 3)); return mesh(worldUV(g, 1.1, w > h && w > d), mat, x, y, z, r) }
const cyl = (a, b, h, mat, x, y, z, r, seg = 24) => mesh(new THREE.CylinderGeometry(a, b, h, seg), mat, x, y, z, r)
const ball = (r, m, x, y, z, s = [1, 1, 1]) => { const q = mesh(new THREE.SphereGeometry(r, 24, 18), m, x, y, z); q.scale.set(...s); return q }
const group = (...c) => { const g = new THREE.Group(); g.add(...c); return g }
/** Turned shape from [radius, height] pairs, optionally flattened and with cloth folds growing toward the hem. */
function lathe(pts, mat, { sx = 1, sz = 1, folds = 0, amp = 0, seg = 40, from = 0, arc = Math.PI * 2, uv = [2, 2] } = {}) {
  const g = new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)), seg, from, arc), p = g.attributes.position, top = Math.max(...pts.map((q) => q[1])), bot = Math.min(...pts.map((q) => q[1]))
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), a = Math.atan2(x, z), k = 1 + amp * Math.pow(Math.max(0, (top - p.getY(i)) / (top - bot || 1)), 1.2) * (Math.sin(a * folds) + 0.4 * Math.sin(a * folds * 1.7 + 1)); p.setXYZ(i, x * k * sx, p.getY(i), z * k * sz) }
  const t = g.attributes.uv; for (let i = 0; i < t.count; i++) t.setXY(i, t.getX(i) * uv[0], t.getY(i) * uv[1])
  g.computeVertexNormals(); return mesh(g, mat)
}
const n3 = (x, y, z, s) => { const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), f = (t) => t * t * (3 - 2 * t), a = f(x - xi), b = f(y - yi), c = f(z - zi), h = (i, j, k) => hash(xi + i + 999, yi + j + 999, zi + k + 999 + s * 31); return lerp(lerp(lerp(h(0, 0, 0), h(1, 0, 0), a), lerp(h(0, 1, 0), h(1, 1, 0), a), b), lerp(lerp(h(0, 0, 1), h(1, 0, 1), a), lerp(h(0, 1, 1), h(1, 1, 1), a), b), c) }
function boulder(s, seed, det = 12, sy = 1, rough = 0.5) {
  const g = new THREE.IcosahedronGeometry(1, det), p = g.attributes.position, v = new V3()
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const n = n3(v.x * 1.4, v.y * 1.4, v.z * 1.4, seed) * 0.6 + n3(v.x * 3.4, v.y * 3.4, v.z * 3.4, seed + 1) * 0.28 + n3(v.x * 8, v.y * 8, v.z * 8, seed + 2) * 0.12, st = Math.round(n * 7) / 7, k = 1 + (lerp(n, st, 0.45) - 0.5) * rough * 2; p.setXYZ(i, v.x * k * s, v.y * k * s * sy, v.z * k * s) }
  g.computeVertexNormals(); return g
}
function smoothShade(g) { const p = g.attributes.position, nn = new Map(), n = g.attributes.normal, key = (i) => `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`; for (let i = 0; i < p.count; i++) { const k = key(i), a = nn.get(k) ?? new V3(); a.x += n.getX(i); a.y += n.getY(i); a.z += n.getZ(i); nn.set(k, a) } for (let i = 0; i < p.count; i++) { const a = nn.get(key(i)).clone().normalize(); n.setXYZ(i, a.x, a.y, a.z) } return g }
export const shadowBlob = (w, d, x = 0, z = 0) => { const m = mesh(new THREE.PlaneGeometry(w, d), M.blob, x, 0.012, z, [-Math.PI / 2, 0, 0]); m.castShadow = m.receiveShadow = false; m.renderOrder = 1; return m }
function smoke(x, y, z) { const g = new THREE.Group(); [[0, 0, 0.26], [0.04, 0.18, 0.36], [0.13, 0.4, 0.5], [0.28, 0.66, 0.66], [0.48, 0.95, 0.8]].forEach(([a, b, s]) => { const q = new THREE.Sprite(puff.m); q.position.set(x + a, y + b, z); q.scale.setScalar(s); g.add(q) }); return g }
function wavy(shape, mat, amp = 0.03, freq = 9) { const g = new THREE.ShapeGeometry(shape, 12), p = g.attributes.position; return [g, p, mat, amp, freq] }
/** A hanging or flying cloth: a fine grid cut to a swallow tail, with waves. */
function clothSheet(w, h, mat, { tail = 0.12, amp = 0.025, along = 'x', nx = 14, ny = 10 } = {}) {
  const g = new THREE.PlaneGeometry(w, h, nx, ny), p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i) + w / 2, y = p.getY(i) - h / 2; const u = x / w, v = -y / h
    if (along === 'x') { x -= tail * u * (1 - Math.abs(v - 0.5) * 2); y *= 1 - u * 0.12; p.setXYZ(i, x, y - u * u * 0.05, Math.sin(u * 8) * amp * u * 1.6) }
    else { y += tail * v * (1 - Math.abs(u - 0.5) * 2) * -1; p.setXYZ(i, x - w / 2, y, Math.sin(u * 9 + v * 2) * amp * (0.3 + v) + 0.01) }
  }
  g.computeVertexNormals(); return mesh(g, mat)
}

// ---------- castle ----------
const T = 0.44
export class Stone {
  constructor() { this.parts = [] }
  box(w, h, d, x, y, z, ry = 0, M4) { const g = new RoundedBoxGeometry(w, h, d, 1, Math.min(0.03, w / 4, h / 4, d / 4)); g.rotateY(ry); g.translate(x, y, z); if (M4) g.applyMatrix4(M4); this.parts.push(worldUV(g, 0.62)); return this }
  add(g) { this.parts.push(worldUV(g, 0.62)); return this }
  mesh(mat = M.stone) { return mesh(mergeGeometries(this.parts.map((g) => { const q = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'uv']) q.setAttribute(k, g.attributes[k]); return q })), mat) }
}
const JR = rng(404)
export function wallRun(S, len, h, M4) {
  const put = (w, hh, d, x, y, z, ry = 0) => S.box(w, hh, d, x, y, z, ry, M4)
  put(len, h, T, len / 2, h / 2, 0); put(len, 0.16, T + 0.14, len / 2, 0.06, 0); put(len, 0.07, T + 0.12, len / 2, h - 0.05, 0)
  const n = Math.max(1, Math.round(len / 0.42)), s = len / n
  for (let i = 0; i < n; i++) { const j = JR(), k = JR(); if (j > 0.03) put(s * (0.52 + k * 0.08), 0.18 + j * 0.05, 0.14, (i + 0.5) * s, h + 0.1, T / 2 - 0.03, (k - 0.5) * 0.06); put(s * 0.56, 0.1, 0.1, (i + 0.5) * s, h + 0.05, -T / 2 + 0.03); put(0.07, 0.09, 0.12, (i + 0.02) * s, h - 0.12, T / 2 + 0.03) }
}
function flag(color, h = 0.7) { const c = clothSheet(0.52, 0.3, cloth(color), { amp: 0.035 }); c.position.set(0.012, h, 0); return group(cyl(0.014, 0.018, h + 0.05, M.beamDark, 0, h / 2, 0, null, 8), ball(0.026, M.brass, 0, h + 0.04, 0), c) }
function coneRoof(r, h, mat) {
  const g = new THREE.Group(), rows = 7
  for (let i = 0; i < rows; i++) { const a = i / rows, b = (i + 1.22) / rows, r0 = r * (1 - a) + 0.012, r1 = r * Math.max(0, 1 - b) + 0.004, q = new THREE.CylinderGeometry(r1, r0, (h * 1.22) / rows, 28, 1, true), uv = q.attributes.uv, reps = Math.max(2, Math.round(r0 * 9)); for (let k = 0; k < uv.count; k++) uv.setX(k, uv.getX(k) * reps + i * 0.37); g.add(mesh(q, mat, 0, h * (a + 0.61 / rows), 0)) }
  g.add(ball(0.04, M.iron, 0, h + 0.02, 0)); return g
}
export function tower(color, h, r = 0.42) {
  const S = new Stone(), g = new THREE.Group(), c = (a, b, hh, y) => { const q = new THREE.CylinderGeometry(a, b, hh, 28); q.translate(0, y, 0); const n = q.toNonIndexed(), p = n.attributes.position, uv = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i += 3) { const an = [0, 1, 2].map((k) => Math.atan2(p.getX(i + k), p.getZ(i + k))); if (Math.max(...an) - Math.min(...an) > 3) an.forEach((v, k) => { if (v < 0) an[k] += Math.PI * 2 }); for (let k = 0; k < 3; k++) { const flat = Math.abs(n.attributes.normal.getY(i)) > 0.9; uv[(i + k) * 2] = flat ? p.getX(i + k) * 0.62 : (an[k] / (Math.PI * 2)) * Math.max(1, Math.round(r * 4.2)); uv[(i + k) * 2 + 1] = (flat ? p.getZ(i + k) : p.getY(i + k)) * 0.62 } } n.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); S.parts.push(n) }
  c(r, r * 1.05, h, h / 2); c(r * 1.05, r * 1.22, 0.26, 0.13); c(r * 1.24, r, 0.14, h + 0.07); c(r * 1.24, r * 1.24, 0.1, h + 0.19)
  for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; S.box(0.16, 0.2, 0.15, Math.sin(a) * r * 1.12, h + 0.33, Math.cos(a) * r * 1.12, a); S.box(0.06, 0.12, 0.12, Math.sin(a) * r * 1.08, h - 0.02, Math.cos(a) * r * 1.08, a) }
  g.add(S.mesh(), cyl(r * 0.8, r * 0.8, 0.34, M.wood, 0, h + 0.42, 0))
  const roof = coneRoof(r * 1.24, r * 1.6, slate(color)); roof.position.y = h + 0.56; g.add(roof)
  const f = flag(color, 0.52); f.position.set(0, h + 0.54 + r * 1.5, 0); g.add(f)
  for (const a of [0, 1, 2, 3]) g.add(box(0.05, 0.26, 0.05, M.dark, Math.sin((a * Math.PI) / 2) * r * 1.01, h * 0.62, Math.cos((a * Math.PI) / 2) * r * 1.01, [0, (a * Math.PI) / 2, 0]))
  g.add(shadowBlob(r * 4, r * 4)); return g
}
export function gatehouse(flowColor, h) {
  const W = 1.5, H = h + 0.42, aw = 0.4, g = new THREE.Group(), s = new THREE.Shape()
  s.moveTo(-W / 2, 0); s.lineTo(-W / 2, H); s.lineTo(W / 2, H); s.lineTo(W / 2, 0); s.lineTo(aw, 0); s.lineTo(aw, 0.42); s.absarc(0, 0.42, aw, 0, Math.PI, false); s.lineTo(-aw, 0)
  const S = new Stone(), e = new THREE.ExtrudeGeometry(s, { depth: 0.72, bevelEnabled: false, curveSegments: 20 }); e.translate(0, 0, -0.36); S.add(e)
  for (const x of [-W / 2 + 0.12, W / 2 - 0.12]) for (const z of [-0.36, 0.36]) { S.box(0.28, H + 0.1, 0.18, x, (H + 0.1) / 2, z); S.box(0.34, 0.22, 0.26, x, 0.1, z) }
  S.box(W + 0.06, 0.07, 0.84, 0, H - 0.04, 0)
  for (let i = 0; i < 4; i++) for (const z of [-0.32, 0.32]) S.box(0.2, 0.2, 0.15, -W / 2 + 0.19 + (i * (W - 0.38)) / 3, H + 0.1, z)
  g.add(S.mesh())
  for (const z of [0.375, -0.375]) for (let i = 0; i <= 10; i++) { const a = (i / 10) * Math.PI; g.add(box(0.15, 0.115, 0.07, M.stoneDark, Math.cos(a) * (aw + 0.06), 0.42 + Math.sin(a) * (aw + 0.06), z, [0, 0, a], 0.02)) }
  for (let i = -3; i <= 3; i++) g.add(box(0.03, 0.34, 0.03, M.iron, i * 0.11, 0.74 - Math.abs(i) * 0.035, 0.1), mesh(new THREE.ConeGeometry(0.02, 0.06, 6), M.iron, i * 0.11, 0.55 - Math.abs(i) * 0.035, 0.1, [Math.PI, 0, 0]))
  for (const y of [0.64, 0.74]) g.add(box(0.72, 0.03, 0.035, M.iron, 0, y, 0.1))
  for (const x of [-1, 1]) g.add(box(0.04, 0.66, 0.36, M.wood, x * 0.37, 0.34, -0.12, [0, x * 0.12, 0]))
  for (const z of [1, -1]) for (const x of [-0.62, 0.62]) { const b = clothSheet(0.23, 0.52, cloth(flowColor), { along: 'y', amp: 0.018 }); b.position.set(x, H - 0.12, z * 0.475); if (z < 0) b.rotation.y = Math.PI; g.add(b, cyl(0.012, 0.012, 0.3, M.iron, x, H - 0.11, z * 0.48, [0, 0, Math.PI / 2], 8)) }
  for (const x of [-0.53, 0.53]) { const f = new THREE.Sprite(flameMat('#ff8a1f')); f.position.set(x, 0.7, 0.5); f.scale.set(0.13, 0.2, 1); g.add(f, cyl(0.03, 0.014, 0.14, M.iron, x, 0.56, 0.49, null, 8)) }
  return g
}
const flameMat = byColor((c) => new THREE.SpriteMaterial({ map: flameTex(c), transparent: true, depthWrite: false, toneMapped: false }))
function tuft(w = 0.3, h = 0.2) { const parts = []; for (let i = 0; i < 3; i++) { const p = new THREE.PlaneGeometry(w, h); p.translate(0, h / 2 - 0.008, 0); p.rotateY((i * Math.PI) / 3); const n = p.attributes.normal; for (let k = 0; k < n.count; k++) n.setXYZ(k, 0, 1, 0); parts.push(p) } return mergeGeometries(parts) }
export const tuftGeo = lazy({ g: () => tuft() })
function scatter(list, mat, r, tint) { const m = new THREE.InstancedMesh(tuftGeo.g, mat, list.length), o = new THREE.Object3D(), C = new THREE.Color(); list.forEach(([x, y, z], i) => { o.position.set(x, y, z); o.rotation.y = r() * 6; const k = 0.55 + r() * 0.9; o.scale.set(k, k * (0.6 + r() * 0.7), k); o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.setColorAt(i, tint(C)) }); m.receiveShadow = true; m.frustumCulled = false; return m }
export function zone({ x, z, w, d, h, color, base = 0, gates = [] }) {
  const g = new THREE.Group(); g.position.set(x, base, z)
  const fl = new THREE.PlaneGeometry(w - 0.1, d - 0.1); fl.rotateX(-Math.PI / 2); const floor = mesh(worldUV(fl, 0.28), court(color), 0, 0.025, 0); floor.castShadow = false; g.add(floor)
  const r = rng(Math.round(w * 97 + d * 31)), L = [], zc = new THREE.Color(color)
  for (let i = 0; i < w * d * 7; i++) { const a = (r() - 0.5) * (w - 0.7), b = (r() - 0.5) * (d - 0.7); if (n3(a * 0.8, 1, b * 0.8, 5) > 0.47) L.push([a, 0.02, b]) }
  g.add(scatter(L, M.zoneBlades, r, (C) => C.copy(zc).lerp(new THREE.Color('#8d8a70'), 0.3 + r() * 0.2)))
  const S = new Stone(), sides = { s: [0, d / 2, 0, w], n: [0, -d / 2, Math.PI, w], e: [w / 2, 0, Math.PI / 2, d], w: [-w / 2, 0, -Math.PI / 2, d] }
  for (const [k, [px, pz, ry, len]] of Object.entries(sides)) {
    const mine = gates.filter((q) => q.side === k).map((q) => ({ ...q, u: k === 'n' || k === 'e' ? -q.at : q.at })).sort((a, b) => a.u - b.u); let from = -len / 2
    const st = new THREE.PlaneGeometry(len, 1.15); st.rotateX(-Math.PI / 2); const sh = mesh(st, M.strip, px, 0.034, pz, [0, ry, 0]); sh.castShadow = false; g.add(sh)
    const run = (a, b) => { if (b - a > 0.05) wallRun(S, b - a, h, new THREE.Matrix4().makeRotationY(ry).setPosition(px, 0, pz).multiply(new THREE.Matrix4().makeTranslation(a, 0, 0))) }
    for (const q of mine) { run(from, q.u - 0.72); from = q.u + 0.72; const gh = gatehouse(q.color, h); gh.rotation.y = ry; const o = new V3(q.u, 0, 0).applyAxisAngle(new V3(0, 1, 0), ry); gh.position.set(px + o.x, 0, pz + o.z); g.add(gh) }
    run(from, len / 2)
  }
  g.add(S.mesh())
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const t = tower(color, h + 0.45, Math.min(0.5, w * 0.1)); t.position.set((sx * w) / 2, 0, (sz * d) / 2); g.add(t) }
  return g
}

// ---------- road ----------
const roadEdge = lazy({ m: () => { const c = mk(256), g = c.getContext('2d'), im = g.createImageData(256, 256); for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) { const u = x / 256, v = y / 256, n = fbm(u, v, 8, 201, 4), a = smooth(0.0, 0.3, Math.min(u, 1 - u) + (n - 0.5) * 0.22); const L = 0.7 + n * 0.5; im.data.set([128 * L, 104 * L, 70 * L, a * 255], (y * 256 + x) * 4) } g.putImageData(im, 0, 0); return std({ map: toTex(c, true), transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }) } })
const lineMat = byColor((c) => std({ color: c, emissive: c, emissiveIntensity: 0.35, roughness: 0.8, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }))
export function road(points, color, { dashed = false, y = 0.05, width = 0.62, cart = 0.5 } = {}) {
  const curve = new THREE.CatmullRomCurve3(points.map(([a, b]) => new V3(a, 0, b)), false, 'centripetal'), L = curve.getLength(), N = Math.ceil(L * 10), g = new THREE.Group()
  const ribbon = (wd, yy, mat, from = 0, to = 1, uvs = 0.6, full = false) => {
    const pos = [], uv = [], idx = [], n = Math.max(2, Math.ceil(N * (to - from)))
    for (let i = 0; i <= n; i++) { const t = from + ((to - from) * i) / n, p = curve.getPointAt(t), q = curve.getTangentAt(t); for (const s of [-1, 1]) { const wob = wd > 0.3 ? 1 + 0.13 * (n3(t * L * 2.4, s * 3, 1, 9) - 0.5) : 1; pos.push(p.x - q.z * s * (wd / 2) * wob, yy, p.z + q.x * s * (wd / 2) * wob); uv.push(full ? (s + 1) / 2 : s * wd * 0.5 * uvs, t * L * uvs) } if (i < n) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2) } }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals(); const m = mesh(geo, mat); m.castShadow = false; return m
  }
  g.add(ribbon(width + 0.5, y - 0.012, roadEdge.m, 0, 1, 0.6, true), ribbon(width, y, M.cobble))
  if (!dashed) g.add(ribbon(0.1, y + 0.012, lineMat(color))); else { const n = Math.round(L / 0.42); for (let i = 0; i < n; i++) g.add(ribbon(0.11, y + 0.012, lineMat(color), i / n, (i + 0.6) / n)) }
  if (cart !== null) { const p = curve.getPointAt(cart), q = curve.getTangentAt(cart), c = wagon(color); c.position.set(p.x, y, p.z); c.rotation.y = Math.atan2(-q.z, q.x); g.add(c) }
  return g
}
function wheel(r) {
  const g = group(mesh(new THREE.TorusGeometry(r * 0.92, r * 0.1, 8, 32), M.beam), mesh(new THREE.TorusGeometry(r, r * 0.045, 6, 32), M.iron), cyl(r * 0.19, r * 0.19, r * 0.42, M.beam, 0, 0, 0, [Math.PI / 2, 0, 0]), cyl(r * 0.1, r * 0.1, r * 0.5, M.iron, 0, 0, 0, [Math.PI / 2, 0, 0]))
  for (let i = 0; i < 5; i++) g.add(box(r * 1.84, r * 0.1, r * 0.1, M.beam, 0, 0, 0, [0, 0, (i * Math.PI) / 5])); return g
}
export function wagon(color) {
  const g = group(box(0.46, 0.035, 0.28, M.wood, 0, 0.17, 0), box(0.3, 0.025, 0.025, M.beamDark, 0.36, 0.17, 0))
  for (const z of [0.14, -0.14]) for (const y of [0.215, 0.265]) g.add(box(0.46, 0.04, 0.02, M.wood, 0, y, z)); g.add(box(0.02, 0.1, 0.28, M.wood, -0.22, 0.24, 0), box(0.02, 0.1, 0.28, M.wood, 0.22, 0.24, 0))
  for (const [x, z, s] of [[-0.11, -0.05, 1], [0.03, 0.05, 1.1], [0.13, -0.05, 0.9], [-0.06, 0.07, 0.85]]) g.add(ball(0.075 * s, cloth(color), x, 0.25 + 0.03 * s, z, [1, 1.15, 0.9]), cyl(0.016, 0.03, 0.04, cloth(color), x, 0.35 * (0.97 + 0.03 * s), z, null, 10))
  for (const x of [-0.14, 0.14]) for (const z of [-0.18, 0.18]) { const w = wheel(0.1); w.position.set(x, 0.11, z); g.add(w) }
  g.add(shadowBlob(0.8, 0.6)); return g
}

// ---------- workshop ----------
function gear(r, teeth, mat, t = 0.07) {
  const s = new THREE.Shape(), n = teeth * 4; for (let i = 0; i <= n; i++) { const a = ((i + (i % 4 === 1 ? -0.25 : i % 4 === 0 ? 0.25 : 0)) / n) * Math.PI * 2, k = i % 4 < 2 ? r : r * 0.83; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * k, Math.sin(a) * k) }
  for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2, h = new THREE.Path(), w = 0.44; h.absarc(0, 0, r * 0.66, a, a + w * 2, false); h.absarc(0, 0, r * 0.3, a + w * 1.7, a + 0.15, true); s.holes.push(h) }
  const e = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 1, curveSegments: 8 }); e.translate(0, 0, -t / 2)
  return group(mesh(worldUV(e, 1.2), mat), cyl(r * 0.17, r * 0.17, t * 2, M.iron, 0, 0, 0, [Math.PI / 2, 0, 0]), cyl(r * 0.08, r * 0.08, t * 2.6, M.steel, 0, 0, 0, [Math.PI / 2, 0, 0]))
}
function shingleRoof(w, h, d, mat) {
  const g = new THREE.Group(), a = Math.atan2(h, d / 2), L = Math.hypot(h, d / 2) + 0.17, rows = 9, q = rng(6), G = []
  for (const s of [-1, 1]) for (let i = 0; i < rows; i++) {
    const n = Math.round(w / 0.17), step = (w + 0.3) / n
    for (let k = 0; k < n; k++) { const t = 0.024 + q() * 0.012, len = (L / rows) * (1.5 + q() * 0.18), b = new THREE.BoxGeometry(step * 0.955, t, len), uv = b.attributes.uv, off = Math.floor(q() * 5) / 5; for (let m = 0; m < uv.count; m++) uv.setXY(m, off + 0.01 + uv.getX(m) * 0.18, uv.getY(m) * 0.6 + q() * 0.01); b.rotateX(0.075); b.rotateZ((q() - 0.5) * 0.025); b.translate(-(w + 0.3) / 2 + (k + 0.5 + (i % 2 ? 0.25 : -0.25) * 0.5) * step, 0.028, L / 2 - (i + 0.62) * (L / rows)); if (s < 0) b.rotateY(Math.PI); b.rotateX(s * a); b.translate(0, h / 2 - 0.03, (s * (d / 2 + 0.06)) / 2); G.push(b) }
  }
  g.add(mesh(mergeGeometries(G), mat))
  for (const s of [-1, 1]) { g.add(box(w + 0.22, 0.03, L, M.wood, 0, h / 2 - 0.045, (s * (d / 2 + 0.06)) / 2, [s * a, 0, 0])); for (const x of [-(w + 0.24) / 2, (w + 0.24) / 2]) g.add(box(0.05, 0.09, L + 0.02, M.beam, x, h / 2 - 0.05, (s * (d / 2 + 0.06)) / 2, [s * a, 0, 0])) }
  const t = new THREE.Shape(); t.moveTo(-d / 2, 0); t.lineTo(d / 2, 0); t.lineTo(0, h); const e = new THREE.ExtrudeGeometry(t, { depth: w - 0.02, bevelEnabled: false }); e.translate(0, 0, -(w - 0.02) / 2); e.rotateY(Math.PI / 2); g.add(mesh(worldUV(e, 0.9), M.plaster))
  for (const x of [-w / 2, w / 2]) g.add(box(0.05, h * 0.92, 0.06, M.beam, x, h * 0.46, 0), box(0.05, 0.06, d * 0.55, M.beam, x, h * 0.42, 0))
  const cap = cyl(0.05, 0.05, w + 0.34, mat, 0, h + 0.03, 0, [0, 0, Math.PI / 2], 10); g.add(cap); return g
}
export function workshop(roof = '#4f86d9') {
  const g = new THREE.Group(), S = new Stone(), q = rng(15)
  S.box(1.5, 0.5, 1.05, 0, 0.25, 0).box(1.58, 0.12, 1.13, 0, 0.05, 0).box(0.66, 0.34, 0.7, -1.0, 0.17, 0.1).box(0.3, 1.75, 0.3, 0.46, 0.88, -0.36).box(0.38, 0.07, 0.38, 0.46, 1.66, -0.36).box(0.34, 0.07, 0.34, 0.46, 1.75, -0.36)
  for (const x of [-0.75, 0.75]) for (const z of [-0.52, 0.52]) for (let i = 0; i < 3; i++) S.box(i % 2 ? 0.14 : 0.2, 0.15, i % 2 ? 0.2 : 0.14, x, 0.09 + i * 0.165, z)
  g.add(S.mesh(), box(1.46, 0.42, 1.0, M.plaster, 0, 0.7, 0), cyl(0.07, 0.08, 0.12, M.iron, 0.46, 1.83, -0.36, null, 12))
  for (const x of [-0.72, -0.36, 0, 0.36, 0.72]) for (const z of [0.5, -0.5]) g.add(box(0.06, 0.42, 0.055, M.beam, x, 0.7, z))
  for (const z of [0.505, -0.505]) g.add(box(0.045, 0.46, 0.04, M.beam, -0.54, 0.7, z, [0, 0, 0.62]), box(0.045, 0.46, 0.04, M.beam, 0.17, 0.7, z, [0, 0, -0.62]))
  for (const z of [-0.51, 0.51]) g.add(box(1.54, 0.075, 0.075, M.beam, 0, 0.52, z), box(1.54, 0.075, 0.075, M.beam, 0, 0.9, z)); for (const x of [0.74, -0.74]) { g.add(box(0.075, 0.075, 1.04, M.beam, x, 0.52, 0), box(0.075, 0.075, 1.04, M.beam, x, 0.9, 0)); for (const z of [-0.5, 0, 0.5]) g.add(box(0.06, 0.42, 0.07, M.beam, x, 0.7, z)) }
  for (let i = 0; i < 9; i++) g.add(box(0.05, 0.05, 0.12, M.beamDark, -0.64 + i * 0.16, 0.95, 0.55))
  const r = shingleRoof(1.46, 0.6, 1.04, slate(roof)); r.position.y = 0.93; g.add(r)
  // forge mouth: a round arch with fire inside
  g.add(box(0.36, 0.4, 0.06, M.dark, 0.08, 0.22, 0.52)); for (let i = 0; i <= 8; i++) { const a = (i / 8) * Math.PI; g.add(box(0.1, 0.075, 0.07, M.stoneDark, 0.08 + Math.cos(a) * 0.2, 0.3 + Math.sin(a) * 0.17, 0.545, [0, 0, a], 0.015)) } for (const x of [-0.12, 0.28]) g.add(box(0.09, 0.3, 0.07, M.stoneDark, x, 0.15, 0.545))
  for (const [x, s] of [[0.0, 0.2], [0.09, 0.3], [0.17, 0.2]]) { const f = new THREE.Sprite(flameMat('#ff7a1a')); f.position.set(x, 0.07 + s / 2, 0.575); f.scale.set(s * 0.75, s, 1); g.add(f) } for (let i = 0; i < 7; i++) g.add(ball(0.03, i % 2 ? M.glow : M.dark, -0.03 + i * 0.036, 0.05, 0.56))
  const light = new THREE.PointLight('#ff7a20', 0.9, 1.9); light.position.set(0.08, 0.26, 0.85); g.add(light)
  for (const [x, z, ry] of [[-0.18, 0.505, 0], [0.54, 0.505, 0], [0.745, 0.25, Math.PI / 2]]) { const wn = group(box(0.18, 0.2, 0.02, winGlow(), 0, 0, 0), box(0.21, 0.025, 0.04, M.beam, 0, 0.1, 0.01), box(0.22, 0.03, 0.06, M.beam, 0, -0.1, 0.015), box(0.014, 0.2, 0.03, M.beamDark, 0, 0, 0.01), box(0.18, 0.014, 0.03, M.beamDark, 0, 0, 0.01)); for (const s of [-1, 1]) wn.add(box(0.025, 0.22, 0.04, M.beam, s * 0.1, 0, 0.01)); wn.position.set(x, 0.71, z); wn.rotation.y = ry; g.add(wn) }
  for (let i = 0; i < 6; i++) g.add(box(0.125, 0.03, 1.0 + q() * 0.05, M.wood, -1.34 + i * 0.13, 0.86 + i * 0.03, 0.08, [0, 0, 0.22])); for (const z of [-0.32, 0.48]) { g.add(box(0.06, 0.84, 0.06, M.beam, -1.33, 0.42, z), box(0.8, 0.05, 0.05, M.beam, -1.0, 0.86, z, [0, 0, 0.22])) }
  const a = gear(0.34, 16, M.brass); a.position.set(-0.98, 0.62, 0.53); g.add(a); const b = gear(0.2, 10, M.iron); b.position.set(-1.4, 0.32, 0.56); b.rotation.z = 0.2; g.add(b)
  const barrel = (x, z) => group(lathe([[0.085, 0], [0.105, 0.08], [0.112, 0.14], [0.105, 0.2], [0.085, 0.28], [0.075, 0.28], [0.075, 0.265], [0, 0.265]], M.wood, { uv: [2, 1], seg: 24 }), ...[0.05, 0.23].map((y) => cyl(0.103, 0.103, 0.02, M.iron, 0, y, 0))).translateX(x).translateZ(z)
  g.add(barrel(0.94, 0.32), barrel(1.06, 0.1), cyl(0.1, 0.12, 0.17, M.trunk, 0.56, 0.085, 0.86), box(0.2, 0.05, 0.11, M.iron, 0.56, 0.24, 0.86), box(0.09, 0.07, 0.08, M.iron, 0.56, 0.19, 0.86), mesh(new THREE.ConeGeometry(0.045, 0.13, 14), M.iron, 0.72, 0.245, 0.86, [0, 0, -Math.PI / 2]))
  for (let i = 0; i < 9; i++) g.add(cyl(0.045, 0.045, 0.34, M.trunk, 0.92 + (i % 3) * 0.092 + (i > 5 ? 0.046 : 0), 0.05 + Math.floor(i / 3) * 0.08, -0.32, [Math.PI / 2, 0, 0], 10))
  g.add(smoke(0.46, 2.0, -0.36), shadowBlob(3.4, 2.4, -0.1, 0.05)); return g
}
const winGlow = () => once('win', () => std({ color: '#3a2408', emissive: '#ff9b32', emissiveIntensity: 1.15, roughness: 0.3 }))

// ---------- gold mine ----------
export function mine() {
  const g = new THREE.Group(), r = rng(12), rock = (x, y, z, s, sy, sd) => g.add(mesh(worldUV(smoothShade(boulder(s, sd, 14, sy, 0.55)), 0.75), M.rock, x, y, z, [0, sd, 0]))
  rock(0, 0.25, -0.32, 0.86, 1.15, 1); rock(-0.68, 0.1, -0.2, 0.58, 1.0, 2); rock(0.72, 0.08, -0.25, 0.58, 0.95, 3); rock(0.32, 0.52, -0.55, 0.52, 1.1, 4); rock(-0.35, 0.45, -0.5, 0.5, 1.15, 5)
  for (let i = 0; i < 16; i++) { const a = r() * 7, d = 0.9 + r() * 0.5, s = 0.04 + r() * 0.1; if (Math.abs(Math.cos(a) * d) < 0.45 && Math.sin(a) > 0) continue; g.add(mesh(worldUV(smoothShade(boulder(s, i + 20, 4, 0.75, 0.6)), 1.5), M.rock, Math.cos(a) * d, s * 0.3, Math.sin(a) * d * 0.75)) }
  g.add(box(0.6, 0.66, 0.5, M.dark, 0, 0.3, 0.3))
  for (const x of [-0.34, 0.34]) g.add(cyl(0.05, 0.06, 0.74, M.trunk, x, 0.36, 0.58, [0, 0, x * -0.12], 14), cyl(0.045, 0.05, 0.7, M.trunk, x * 0.8, 0.34, 0.42, null, 12), cyl(0.03, 0.03, 0.26, M.beam, x * 0.78, 0.63, 0.58, [0, 0, x > 0 ? 0.8 : -0.8], 10))
  g.add(cyl(0.06, 0.055, 1.0, M.trunk, 0, 0.76, 0.58, [0, 0, Math.PI / 2 + 0.02], 14)); for (let i = 0; i < 6; i++) g.add(box(0.135, 0.028, 0.42 + r() * 0.05, M.wood, -0.36 + i * 0.145, 0.845 + r() * 0.01, 0.52, [0.2, (r() - 0.5) * 0.05, 0]))
  g.add(box(0.05, 0.08, 0.05, M.glow, 0.2, 0.61, 0.64), cyl(0.04, 0.04, 0.015, M.iron, 0.2, 0.66, 0.64), cyl(0.004, 0.004, 0.06, M.iron, 0.2, 0.7, 0.64)); const li = new THREE.PointLight('#ffa040', 0.35, 1.2); li.position.set(0.2, 0.58, 0.74); g.add(li)
  const nug = (x, y, z, s) => g.add(mesh(boulder(s, Math.floor(r() * 99), 2, 0.85, 0.7), M.gold, x, y, z, [r() * 3, r() * 3, 0]))
  // veins: nuggets pushed out of the rock along the surface facing the viewer
  g.updateMatrixWorld(true); const ray = new THREE.Raycaster(), rocks = g.children.filter((c) => c.material === M.rock)
  for (const [vx, vy, dx, dy] of [[-0.95, 0.28, 0.08, 0.085], [-0.42, 0.88, 0.1, 0.055], [0.52, 0.42, 0.085, 0.07], [0.05, 1.0, 0.1, -0.012]]) for (let i = 0; i < 6; i++) { ray.set(new V3(vx + dx * i + (r() - 0.5) * 0.05, vy + dy * i + (r() - 0.5) * 0.05, 4), new V3(0, -0.02, -1)); const h = ray.intersectObjects(rocks)[0]; if (h && h.point.y > 0.1) nug(h.point.x, h.point.y, h.point.z, 0.035 + r() * 0.045) }
  for (const x of [-0.13, 0.13]) g.add(box(0.025, 0.04, 1.0, M.iron, x, 0.06, 0.98)); for (let i = 0; i < 6; i++) g.add(box(0.42, 0.035, 0.075, M.beamDark, (r() - 0.5) * 0.03, 0.025, 0.58 + i * 0.17, [0, (r() - 0.5) * 0.1, 0]))
  for (const s of [-1, 1]) for (const y of [0.22, 0.29, 0.36]) g.add(box(0.022, 0.065, 0.42, M.wood, s * 0.18, y, 1.05), box(0.36, 0.065, 0.022, M.wood, 0, y, 1.05 + s * 0.2)); g.add(box(0.36, 0.02, 0.4, M.wood, 0, 0.19, 1.05)); for (const x of [-0.185, 0.185]) for (const z of [0.85, 1.25]) g.add(box(0.035, 0.24, 0.035, M.iron, x, 0.29, z))
  for (const x of [-0.16, 0.16]) for (const z of [0.93, 1.17]) g.add(cyl(0.07, 0.07, 0.03, M.iron, x, 0.13, z, [0, 0, Math.PI / 2], 20))
  for (let i = 0; i < 26; i++) { const a = r() * 7, d = Math.sqrt(r()); nug(Math.cos(a) * d * 0.14, 0.4 + (1 - d) * 0.12, 1.05 + Math.sin(a) * d * 0.16, 0.035 + r() * 0.03) } for (let i = 0; i < 9; i++) nug(0.58 + (r() - 0.5) * 0.26, 0.03 + (i > 6 ? 0.06 : 0), 0.84 + (r() - 0.5) * 0.22, 0.03 + r() * 0.035)
  g.add(cyl(0.013, 0.015, 0.5, M.beam, -0.56, 0.24, 0.72, [-0.3, 0, 0.12], 8), box(0.34, 0.025, 0.025, M.iron, -0.585, 0.47, 0.65, [-0.3, 0.3, 0.12]), shadowBlob(3.4, 2.8, 0, 0.1)); return g
}

// ---------- knight ----------
export function knight(color = '#22a06b') {
  const g = new THREE.Group(), C = cloth(color), st = M.steel, at = (m, x, y, z, r) => { m.position.set(x, y, z); if (r) m.rotation.set(...r); g.add(m); return m }
  for (const s of [-1, 1]) {
    const x = s * 0.095
    at(lathe([[0.036, 0], [0.048, 0.07], [0.062, 0.2], [0.058, 0.27], [0.05, 0.31]], st), x, 0.07, 0); at(lathe([[0.056, 0], [0.074, 0.12], [0.088, 0.3]], st), x, 0.42, 0)
    g.add(ball(0.062, st, x, 0.405, 0.012, [1, 0.95, 1.05]), box(0.014, 0.1, 0.02, st, x, 0.405, 0.075), cyl(0.066, 0.066, 0.014, st, x, 0.35, 0.003), cyl(0.07, 0.07, 0.014, st, x, 0.46, 0.003))
    for (let i = 0; i < 5; i++) g.add(ball(0.05 - i * 0.0045, st, x + s * i * 0.006, 0.045 - i * 0.004, -0.01 + i * 0.034, [0.95, 0.8, 0.9])) // articulated foot
  }
  // mail skirt under a surcoat with folds
  at(lathe([[0.2, 0], [0.185, 0.12], [0.165, 0.3]], M.mail, { sz: 0.78, folds: 7, amp: 0.05, uv: [5, 2] }), 0, 0.56, 0)
  at(lathe([[0.225, 0], [0.2, 0.12], [0.165, 0.3], [0.168, 0.34]], C, { sz: 0.78, folds: 9, amp: 0.09, uv: [3, 1] }), 0, 0.62, 0)
  at(lathe([[0.166, 0], [0.185, 0.1], [0.205, 0.22], [0.2, 0.3], [0.15, 0.37], [0.075, 0.4]], C, { sz: 0.72, folds: 5, amp: 0.012, uv: [3, 1.4] }), 0, 0.95, 0)
  at(lathe([[0.176, 0], [0.18, 0.02], [0.18, 0.04], [0.174, 0.055]], M.leather, { sz: 0.79 }), 0, 0.925, 0); g.add(box(0.06, 0.055, 0.018, M.brass, 0, 0.952, 0.14)); at(lathe([[0.125, 0], [0.13, 0.03], [0.085, 0.075], [0.075, 0.1]], M.mail, { uv: [4, 1] }), 0, 1.29, 0)
  const e = new THREE.Shape(); e.moveTo(-0.045, 0); e.lineTo(0.045, 0); e.lineTo(0.065, 0.12); e.lineTo(-0.065, 0.12); const em = mesh(new THREE.ShapeGeometry(e), cloth('#f3e6c4'), 0, 1.09, 0.158, [-0.02, 0, 0]); g.add(em)
  // arms
  const limb = (a, b, r0, r1, m) => { const A = new V3(...a), B = new V3(...b), d = B.clone().sub(A), L = d.length(), q = lathe([[r0 * 0.85, 0], [r0, L * 0.25], [r1, L * 0.85], [r1 * 0.9, L]], m, { seg: 24 }); q.position.copy(A); q.quaternion.setFromUnitVectors(new V3(0, 1, 0), d.normalize()); g.add(q) }
  for (const s of [-1, 1]) {
    const sh = [s * 0.235, 1.25, 0], el = [s * 0.3, 1.02, 0.02], ha = s < 0 ? [-0.31, 1.0 - 0.02, 0.24] : [0.25, 0.95, 0.22]
    limb(sh, el, 0.056, 0.05, M.mail); limb(el, ha, 0.052, 0.04, st); g.add(ball(0.056, st, ...el, [1, 1, 1.05]), cyl(0.07, 0.05, 0.02, st, el[0] + s * 0.03, el[1], el[2], [0, 0, Math.PI / 2]))
    for (let i = 0; i < 4; i++) { const q = mesh(new THREE.SphereGeometry(0.098 - i * 0.007, 28, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), st, s * (0.215 + i * 0.024), 1.255 - i * 0.034, 0, [0, 0, -s * (0.35 + i * 0.12)]); q.scale.set(1, 0.8, 1); q.material = steel2(); g.add(q) }
    g.add(ball(0.045, st, ...ha, [0.9, 1.05, 1.1])); for (let i = 0; i < 4; i++) g.add(ball(0.017, st, ha[0] - s * 0.012, ha[1] + 0.03 - i * 0.021, ha[2] + 0.035)); limb([lerp(el[0], ha[0], 0.55), lerp(el[1], ha[1], 0.55), lerp(el[2], ha[2], 0.55)], ha, 0.055, 0.042, st)
  }
  // closed helm with a pointed visor
  const hy = 1.36
  at(lathe([[0.088, 0], [0.098, 0.03], [0.108, 0.1], [0.108, 0.16], [0.096, 0.215], [0.068, 0.255], [0.03, 0.275], [0.001, 0.28]], st, { sz: 1.12, seg: 48 }), 0, hy, 0); at(lathe([[0.1, 0], [0.108, 0.012], [0.1, 0.026]], M.brass, { sz: 1.12 }), 0, hy + 0.01, 0)
  const vz = new THREE.SphereGeometry(0.113, 40, 24, Math.PI * 0.05, Math.PI * 0.9, Math.PI * 0.3, Math.PI * 0.45), vp = vz.attributes.position; for (let i = 0; i < vp.count; i++) { const f = Math.pow(Math.max(0, vp.getZ(i) / 0.113), 6) * 0.045 * (vp.getY(i) < 0.04 ? 1 : 0.35); vp.setZ(i, vp.getZ(i) * 1.08 + f) } vz.computeVertexNormals(); const vis = mesh(vz, steel2(), 0, hy + 0.115, 0.004); g.add(vis)
  for (const s of [-1, 1]) { g.add(box(0.075, 0.012, 0.03, M.dark, s * 0.047, hy + 0.158, 0.112, [0, s * 0.42, 0]), cyl(0.016, 0.016, 0.02, M.brass, s * 0.112, hy + 0.14, 0, [0, 0, Math.PI / 2], 14)); for (let i = 0; i < 6; i++) g.add(ball(0.005, M.dark, s * (0.036 + (i % 3) * 0.015), hy + 0.095 - Math.floor(i / 3) * 0.02, 0.139 - (i % 3) * 0.009)) }
  g.add(box(0.012, 0.03, 0.2, M.brass, 0, hy + 0.278, -0.02, [-0.12, 0, 0]))
  // horsehair crest: many thin curved strands
  const hair = [], q = rng(3); for (let i = 0; i < 150; i++) { const z0 = 0.06 - q() * 0.12, sp = (q() - 0.5) * 0.05, c = new THREE.QuadraticBezierCurve3(new V3(sp * 0.2, 0.27, z0), new V3(sp, 0.42 + q() * 0.04, z0 - 0.07), new V3(sp * 2.2, 0.22 - q() * 0.16, z0 - 0.2 - q() * 0.07)); const t = new THREE.TubeGeometry(c, 7, 0.0045, 3); hair.push(t) } g.add(mesh(mergeGeometries(hair), C, 0, hy, 0))
  // cape, open at the front
  at(lathe([[0.3, 0], [0.27, 0.2], [0.23, 0.5], [0.2, 0.75], [0.14, 0.86]], C, { sz: 0.85, folds: 11, amp: 0.1, from: Math.PI * 0.6, arc: Math.PI * 0.8, uv: [3, 3], seg: 60 }), 0, 0.42, -0.03)
  // sword at the belt
  g.add(box(0.032, 0.5, 0.016, M.leather, 0.2, 0.68, -0.05, [0.35, 0, 0.1]), box(0.1, 0.014, 0.018, M.brass, 0.175, 0.93, 0.045, [0.35, 0, 0.1]), cyl(0.01, 0.01, 0.1, M.leather, 0.17, 0.98, 0.062, [0.35, 0, 0.1], 8), ball(0.018, M.brass, 0.165, 1.03, 0.08))
  // spear with a pennon
  g.add(cyl(0.012, 0.014, 1.95, M.beam, -0.31, 0.99, 0.262, null, 12), cyl(0.02, 0.014, 0.08, M.iron, -0.31, 1.98, 0.262, null, 12)); const tip = mesh(new THREE.OctahedronGeometry(0.05, 0), st, -0.31, 2.08, 0.262); tip.scale.set(0.6, 1.9, 0.22); g.add(tip); const pn = clothSheet(0.36, 0.2, C, { tail: 0.16, amp: 0.03 }); pn.position.set(-0.32, 1.93, 0.262); pn.rotation.y = Math.PI; g.add(pn)
  // curved shield
  const sg = (k, dz) => { const s = new THREE.Shape(); s.moveTo(-0.17 * k, 0.2 * k); s.quadraticCurveTo(0, 0.225 * k, 0.17 * k, 0.2 * k); s.bezierCurveTo(0.18 * k, 0, 0.12 * k, -0.18 * k, 0, -0.29 * k); s.bezierCurveTo(-0.12 * k, -0.18 * k, -0.18 * k, 0, -0.17 * k, 0.2 * k); const o = new THREE.ExtrudeGeometry(s, { depth: 0.018, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 2, curveSegments: 20 }), p = o.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + dz - p.getX(i) ** 2 * 1.5); o.computeVertexNormals(); return worldUV(o, 1.6) }
  const sd = group(mesh(sg(1.07, 0), st), mesh(sg(0.97, 0.013), paint(color))); const ks = mesh(new THREE.ShapeGeometry(e), paint('#f3e6c4'), 0, -0.05, 0.047); ks.scale.setScalar(1.5); sd.add(ks); for (let i = 0; i < 5; i++) sd.add(ball(0.009, M.brass, -0.14 + i * 0.07, 0.185, 0.03 - (-0.14 + i * 0.07) ** 2 * 1.5)); sd.position.set(0.31, 0.93, 0.27); sd.rotation.set(-0.04, 0.42, 0); g.add(sd, shadowBlob(1.1, 0.9))
  g.scale.setScalar(0.86); return group(g)
}
const steel2 = () => once('steel2', () => std({ ...maps('metal'), color: '#d5d9de', metalness: 0.92, side: THREE.DoubleSide }))

// ---------- clockwork engine ----------
export function machine() {
  const g = new THREE.Group(); for (let i = 0; i < 6; i++) g.add(box(1.5, 0.06, 0.128, M.wood, 0, 0.38, -0.33 + i * 0.132)); for (const z of [0.4, -0.4]) g.add(box(1.62, 0.1, 0.08, M.beam, 0, 0.31, z)); for (const x of [-0.7, 0.7]) g.add(box(0.08, 0.08, 0.8, M.beam, x, 0.31, 0), box(0.03, 0.13, 0.03, M.iron, x, 0.33, 0.44))
  for (const x of [-0.52, 0.52]) { g.add(cyl(0.025, 0.025, 1.06, M.iron, x, 0.27, 0, [Math.PI / 2, 0, 0])); for (const z of [-0.5, 0.5]) { const w = wheel(0.25); w.position.set(x, 0.275, z); g.add(w) } }
  const H = [0, 0, Math.PI / 2]; g.add(cyl(0.3, 0.3, 0.82, M.copper, -0.28, 0.75, -0.05, H, 48)); for (const x of [-0.66, -0.28, 0.1]) { g.add(cyl(0.311, 0.311, 0.045, M.brass, x, 0.75, -0.05, H, 48)); for (let i = 0; i < 22; i++) { const a = (i / 22) * Math.PI * 2; g.add(mesh(new THREE.SphereGeometry(0.0095, 6, 4), M.brass, x, 0.75 + Math.sin(a) * 0.313, -0.05 + Math.cos(a) * 0.313)) } }
  g.add(ball(0.3, M.copper, -0.69, 0.75, -0.05, [0.42, 1, 1]), cyl(0.1, 0.1, 0.05, M.iron, -0.81, 0.75, -0.05, H), cyl(0.075, 0.075, 0.06, M.brass, -0.82, 0.75, -0.05, H)); for (const x of [-0.56, 0]) g.add(box(0.07, 0.16, 0.5, M.iron, x, 0.46, -0.05))
  const cp = lathe([[0.1, 0], [0.085, 0.04], [0.08, 0.42], [0.1, 0.46], [0.145, 0.56], [0.15, 0.6], [0.135, 0.6], [0.09, 0.5]], M.iron); cp.position.set(-0.5, 1.02, -0.05); g.add(cp, cyl(0.105, 0.105, 0.03, M.brass, -0.5, 1.06, -0.05), smoke(-0.5, 1.74, -0.05), ball(0.09, M.brass, -0.1, 1.04, -0.05, [1, 0.8, 1]), cyl(0.02, 0.02, 0.12, M.brass, -0.1, 1.14, -0.05))
  const pipe = (pts, r, m) => g.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new V3(...p))), 40, r, 12), m)); pipe([[-0.1, 1.1, 0], [0.06, 1.14, 0.08], [0.2, 1.0, 0.16], [0.24, 0.6, 0.2], [0.24, 0.42, 0.2]], 0.022, M.copper); pipe([[-0.62, 0.55, 0.22], [-0.5, 0.48, 0.32], [-0.1, 0.48, 0.34], [0.12, 0.5, 0.26]], 0.017, M.brass)
  g.add(cyl(0.085, 0.085, 0.045, M.brass, -0.4, 0.83, 0.25, [Math.PI / 2 - 0.25, 0, 0], 32), cyl(0.07, 0.07, 0.05, paint('#f4ecd8'), -0.4, 0.8305, 0.252, [Math.PI / 2 - 0.25, 0, 0], 32), box(0.055, 0.008, 0.006, M.dark, -0.388, 0.843, 0.28, [-0.25, 0, 0.7], 0.001))
  for (const z of [-0.3, 0.2]) g.add(box(0.085, 1.16, 0.085, M.beam, 0.38, 0.95, z, [0, 0, -0.11]), box(0.085, 1.16, 0.085, M.beam, 0.64, 0.95, z, [0, 0, 0.11]), box(0.32, 0.06, 0.06, M.beam, 0.51, 0.92, z), box(0.2, 0.12, 0.1, M.iron, 0.51, 1.48, z))
  g.add(cyl(0.04, 0.04, 0.66, M.steel, 0.51, 1.5, -0.05, [Math.PI / 2, 0, 0]), box(1.42, 0.11, 0.12, M.beam, 0.42, 1.55, -0.05, [0, 0, 0.16])); for (const k of [-0.6, -0.3, 0.3, 0.62]) g.add(box(0.04, 0.13, 0.14, M.iron, 0.42 + k * Math.cos(0.16), 1.55 + k * Math.sin(0.16), -0.05, [0, 0, 0.16]))
  const cw = lathe([[0.01, 0], [0.085, 0.02], [0.1, 0.08], [0.1, 0.2], [0.07, 0.25], [0.02, 0.27]], M.iron); cw.position.set(1.06, 1.32, -0.05); g.add(cw, cyl(0.015, 0.015, 0.12, M.iron, 1.06, 1.61, -0.05), cyl(0.018, 0.018, 0.42, M.steel, -0.22, 1.24, -0.05), cyl(0.05, 0.05, 0.12, M.brass, -0.22, 1.06, -0.05))
  const a = gear(0.36, 18, M.brass); a.position.set(0.36, 0.8, 0.36); g.add(a); const b = gear(0.2, 10, M.iron); b.position.set(0.84, 0.66, 0.37); b.rotation.z = 0.25; g.add(b, cyl(0.03, 0.03, 0.4, M.iron, 0.36, 0.8, 0.2, [Math.PI / 2, 0, 0]), shadowBlob(2.5, 1.9)); return g
}

// ---------- nature ----------
const treeProto = {}
export function makeTree(kind, seed) {
  const r = rng(seed), g = new THREE.Group(), G = [], add = (P, N, s, tilt) => { const p = new THREE.PlaneGeometry(s, s), o = new THREE.Object3D(); o.position.copy(P); o.lookAt(P.clone().add(tilt)); o.rotateZ(r() * 6); o.updateMatrix(); p.applyMatrix4(o.matrix); const n = p.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, N.x, N.y, N.z); G.push(p) }
  if (kind === 'oak') {
    g.add(lathe([[0.13, 0], [0.085, 0.08], [0.065, 0.35], [0.05, 0.7]], M.trunk, { folds: 5, amp: 0.12, seg: 14, uv: [2, 3] })); for (let i = 0; i < 4; i++) { const a = i * 1.6; g.add(cyl(0.015, 0.035, 0.45, M.trunk, Math.cos(a) * 0.13, 0.68, Math.sin(a) * 0.13, [Math.sin(a) * 0.7, 0, -Math.cos(a) * 0.7], 7)) }
    const c = [[0, 0.98, 0, 0.4], [0.27, 0.82, 0.1, 0.28], [-0.25, 0.85, -0.1, 0.3], [0.03, 0.8, 0.27, 0.27], [-0.05, 0.84, -0.27, 0.27]]
    for (const [x, y, z, R] of c) for (let i = 0; i < 46; i++) { const N = new V3(r() - 0.5, r() - 0.42, r() - 0.5).normalize(), P = N.clone().multiplyScalar(R * (0.72 + r() * 0.35)).add(new V3(x, y, z)); const up = P.clone().sub(new V3(0, 0.7, 0)).normalize(); add(P, up, 0.2 + r() * 0.12, N.clone().add(new V3(r() - 0.5, r() - 0.5, r() - 0.5))) }
    g.add(mesh(mergeGeometries(G), M.leaves))
  } else {
    g.add(lathe([[0.09, 0], [0.06, 0.1], [0.04, 0.8], [0.008, 1.7]], M.trunk, { seg: 10, uv: [2, 5] }))
    for (let l = 0; l < 13; l++) { const f = l / 12, y = 0.3 + f * 1.32, R = 0.52 * (1 - f) ** 0.85 + 0.06, n = Math.round(11 - f * 6); for (let i = 0; i < n; i++) { const a = (i / n) * 6.283 + l * 0.7 + r() * 0.3, len = R * (0.85 + r() * 0.35), p = new THREE.PlaneGeometry(len * 0.85, len, 1, 2), q = p.attributes.position; p.translate(0, -len / 2, 0); for (let k = 0; k < q.count; k++) q.setZ(k, -((q.getY(k) / len) ** 2) * len * 0.25); p.rotateX(-1.12 + f * 0.35 - r() * 0.15); p.rotateY(a); p.translate(0, y, 0); const nn = p.attributes.normal; for (let k = 0; k < nn.count; k++) { const N = new V3(q.getX(k), 0.35, q.getZ(k)).normalize(); nn.setXYZ(k, N.x, N.y, N.z) } G.push(p) } }
    g.add(mesh(mergeGeometries(G), M.needles))
  }
  g.add(shadowBlob(1.3, 1.3)); return g
}
export function tree(r, s = 1) { const k = r() > 0.45 ? 'pine' : 'oak', v = k + Math.floor(r() * 3), g = (treeProto[v] ??= makeTree(k, v.charCodeAt(v.length - 1) * 7)).clone(); g.scale.setScalar(s * (k === 'oak' ? 1.15 : 1)); g.rotation.y = r() * 6; return g }
export function meadow(size, seed, keep = () => true, tufts = 500) {
  const g = new THREE.Group(), r = rng(seed), p = new THREE.PlaneGeometry(size * 3, size * 3); p.rotateX(-Math.PI / 2); const m = mesh(worldUV(p, 0.3), M.grass); m.castShadow = false; g.add(m)
  const L = []; for (let i = 0; i < tufts * 9; i++) { const x = (r() - 0.5) * size, z = (r() - 0.5) * size; if (keep(x, z) && n3(x * 0.6 + 50, 2, z * 0.6 + 50, 8) > r() * 0.75) L.push([x, 0, z]) } g.add(scatter(L, M.blades, r, (C) => C.setHSL(0.2 + r() * 0.06, 0.3, 0.62 + r() * 0.3).multiplyScalar(1.25)))
  const F = []; for (let i = 0; i < tufts / 3; i++) { const x = (r() - 0.5) * size, z = (r() - 0.5) * size; if (keep(x, z)) F.push([x, z]) } const fl = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.018, 0), std({ color: '#ffffff' }), F.length), o = new THREE.Object3D(), C = new THREE.Color(); F.forEach(([x, z], i) => { o.position.set(x, 0.09 + r() * 0.04, z); o.updateMatrix(); fl.setMatrixAt(i, o.matrix); fl.setColorAt(i, C.set(['#f6f1de', '#e9c94a', '#d9d2ea'][Math.floor(r() * 3)])) }); g.add(fl); return g
}
export function flames(color, x, y, z) { const g = new THREE.Group(); for (const [dx, s] of [[-0.13, 0.5], [0.13, 0.45], [0, 0.78]]) { const f = new THREE.Sprite(flameMat(color)); f.position.set(x + dx, y + s * 0.47, z); f.scale.set(s * 0.72, s, 1); g.add(f) } return g }
export function heatRing(color, x, y, z, r) { const q = mesh(new THREE.RingGeometry(r * 0.97, r * 1.1, 64), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, side: THREE.DoubleSide, toneMapped: false }), x, y, z, [-Math.PI / 2, 0, 0]); q.castShadow = false; return q }

export { slate, cloth, court, roadEdge, lineMat }
