// The realistic textures as plain pixels, computed in code. Nothing here uses three.js
// or the page, so a worker can do this slow part while the page stays responsive.

export function rng(seed) {
  let s = seed >>> 0
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
export const lerp = (a, b, t) => a + (b - a) * t
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t) }
export const hash = (x, y, z = 0) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296 }
function noise(u, v, f, seed) {
  const x = u * f, y = v * f, xi = Math.floor(x), yi = Math.floor(y), a = x - xi, b = y - yi, p = (i) => ((i % f) + f) % f
  const s = a * a * (3 - 2 * a), t = b * b * (3 - 2 * b)
  return lerp(lerp(hash(p(xi), p(yi), seed), hash(p(xi + 1), p(yi), seed), s), lerp(hash(p(xi), p(yi + 1), seed), hash(p(xi + 1), p(yi + 1), seed), s), t)
}
export function fbm(u, v, f, seed, oct = 4) { let s = 0, a = 0.5, n = 0; for (let i = 0; i < oct; i++) { s += a * noise(u, v, f, seed + i); n += a; a *= 0.5; f *= 2 } return s / n }
export const shade = (c, m) => [c[0] * m, c[1] * m, c[2] * m]
export const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]
export const hex3 = (h) => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255] }

/** Heights to a normal map. */
export function normals(H, S, k) {
  const out = new Uint8ClampedArray(S * S * 4), w = (i) => (i + S) % S
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = (H[y * S + w(x + 1)] - H[y * S + w(x - 1)]) * k, dy = (H[w(y + 1) * S + x] - H[w(y - 1) * S + x]) * k, l = Math.hypot(dx, dy, 1), i = (y * S + x) * 4
    out[i] = (-dx / l) * 127 + 128; out[i + 1] = (dy / l) * 127 + 128; out[i + 2] = 127 / l + 128; out[i + 3] = 255
  }
  return out
}
/** fn(u,v) returns [height, r, g, b, roughness]. */
function pbr(S, k, fn) {
  const H = new Float32Array(S * S), map = new Uint8ClampedArray(S * S * 4), roughnessMap = new Uint8ClampedArray(S * S * 4)
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const o = fn(x / S, y / S), i = y * S + x, j = i * 4; H[i] = o[0]
    map[j] = o[1]; map[j + 1] = o[2]; map[j + 2] = o[3]; map[j + 3] = 255
    roughnessMap[j] = roughnessMap[j + 1] = roughnessMap[j + 2] = clamp(o[4]) * 255; roughnessMap[j + 3] = 255
  }
  return { size: S, map, normalMap: normals(H, S, (k * S) / 512), roughnessMap }
}

const stoneTex = () => {
  const rows = 7, cuts = []
  for (let r = 0; r < rows; r++) { const q = rng(r + 40), n = 4 + (q() > 0.5 ? 1 : 0), e = [q() * 0.15]; let s = 0; const w = Array.from({ length: n }, () => 0.7 + q() * 0.7); w.forEach((v) => (s += v)); w.slice(0, -1).forEach((v) => e.push(e[e.length - 1] + v / s)); cuts.push(e) }
  return pbr(1024, 5, (u, v) => {
    const wu = u + (noise(u, v, 12, 3) - 0.5) * 0.012, wv = v + (noise(u, v, 12, 4) - 0.5) * 0.01
    const y = (((wv * rows) % rows) + rows) % rows, r = Math.floor(y), fy = y - r, e = cuts[r], x = ((wu % 1) + 1) % 1
    let i = e.length - 1; for (let j = 0; j < e.length; j++) if (x >= e[j]) i = j; if (x < e[0]) i = e.length - 1
    const a = e[i], b = i === e.length - 1 ? e[0] + 1 : e[i + 1], xx = x < a ? x + 1 : x, d = Math.min((xx - a) * 7, (b - xx) * 7, fy, 1 - fy)
    const id = hash(r, i, 7), n = fbm(u, v, 8, 11, 5), fine = fbm(u, v, 48, 21, 3), edge = smooth(0.015, 0.13 + n * 0.08, d)
    const base = mix3([172, 160, 138], [150, 144, 133], id), warm = mix3(base, [178, 142, 98], smooth(0.55, 0.8, hash(r, i, 9)) * 0.55)
    let c = shade(warm, 0.66 + id * 0.2 + n * 0.36 + (fine - 0.5) * 0.28); c = mix3([112, 101, 84], c, edge); c = mix3(c, [92, 98, 52], smooth(0.58, 0.78, fbm(u, v, 5, 61, 4)) * (1 - edge * 0.55) * 0.6)
    return [edge * (0.55 + id * 0.2) + n * 0.28 + fine * 0.12, ...c, 0.86 + fine * 0.14]
  })
}
const cobbleTex = () => {
  const n = 8
  return pbr(1024, 5, (u, v) => {
    const x = u * n, y = v * n, xi = Math.floor(x), yi = Math.floor(y); let f1 = 9, f2 = 9, id = 0
    for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const a = (xi + i + n) % n, b = (yi + j + n) % n, d = Math.hypot(xi + i + 0.18 + hash(a, b, 1) * 0.64 - x, (yi + j + 0.18 + hash(a, b, 2) * 0.64 - y) * 1.1); if (d < f1) { f2 = f1; f1 = d; id = hash(a, b, 3) } else if (d < f2) f2 = d }
    const k = smooth(0.03, 0.34, f2 - f1), m = fbm(u, v, 10, 31, 5), c = shade(mix3([158, 146, 126], [128, 122, 114], id), 0.62 + m * 0.5 + id * 0.12)
    return [Math.sqrt(k) * 0.8 + m * 0.2, ...mix3(shade([104, 86, 60], 0.7 + m * 0.5), c, smooth(0.1, 0.45, k)), 0.92 - k * 0.14]
  })
}
const woodTex = (cols, boards) => pbr(512, 4, (u, v) => {
  const x = u * boards, b = Math.floor(x), f = x - b, id = hash(b, 5), g = fbm(u + (fbm(u, v, 4, 5, 2) - 0.5) * 0.04, v * 0.0625 + id * 0.5, 64, 71 + b, 3), knots = smooth(0.72, 0.85, fbm(u, v, 6, 88, 3)), gap = boards > 1 ? smooth(0, 0.05, Math.min(f, 1 - f)) : 1
  const c = shade(mix3(cols[0], cols[1], g), (0.72 + id * 0.35) * (0.8 + fbm(u, v, 5, 14, 3) * 0.4) * (1 - knots * 0.45))
  return [gap * 0.7 + g * 0.35, ...shade(c, 0.25 + gap * 0.75), 0.82 + g * 0.16]
})
const slateTex = () => pbr(512, 3, (u, v) => {
  const x = u * 5, b = Math.floor(x), f = x - b, id = hash(b, 3), n = fbm(u, v, 9, 51 + b, 4), gap = smooth(0, 0.05, Math.min(f, 1 - f)), L = (0.62 + id * 0.4) * (0.62 + n * 0.62)
  return [gap * 0.6 + n * 0.4 + id * 0.2, ...shade([232, 232, 232], L * (0.3 + gap * 0.7)), 0.62 + n * 0.3]
})
const rockTex = () => pbr(512, 6, (u, v) => {
  const n = fbm(u, v, 4, 91, 6), r = 1 - Math.abs(fbm(u, v, 5, 97, 5) - 0.5) * 5, crack = smooth(0.82, 1, r), f = fbm(u, v, 40, 99, 3)
  return [n * 0.9 - crack * 0.35 + f * 0.2, ...mix3(shade(mix3([134, 116, 92], [168, 152, 128], n), 0.62 + n * 0.55 + (f - 0.5) * 0.35), [66, 54, 42], crack * 0.75), 0.9 + f * 0.1]
})
const plasterTex = () => pbr(512, 2.5, (u, v) => { const n = fbm(u, v, 6, 41, 5), f = fbm(u, v, 50, 45, 3), d = smooth(0.55, 0.8, fbm(u, v, 4, 47, 4)); return [n * 0.5 + f * 0.4, ...mix3(shade([222, 204, 168], 0.8 + n * 0.32), [158, 132, 96], d * 0.6), 0.95] })
const metalTex = () => pbr(512, 1.2, (u, v) => { const n = fbm(u, v, 6, 121, 5), s = fbm(u * 1, v * 0.125, 64, 127, 2), w = smooth(0.5, 0.75, n); const L = 238 - w * 62 - s * 26; return [n * 0.5 + s * 0.12, L, L * 0.985, L * 0.96, 0.32 + w * 0.36 + s * 0.12] })
const clothTex = () => pbr(512, 2.2, (u, v) => { const a = Math.sin(u * Math.PI * 160) * 0.5 + 0.5, b = Math.sin(v * Math.PI * 160) * 0.5 + 0.5, n = fbm(u, v, 5, 131, 5), L = 178 + n * 74 - (a * b) * 22; return [a * 0.2 + b * 0.2 + n * 0.5, L, L, L, 0.95] })
const mailTex = () => pbr(512, 5, (u, v) => { const n = 26, y = v * n, r = Math.floor(y), x = u * n + (r % 2) * 0.5, d = Math.hypot(x - Math.floor(x) - 0.5, y - r - 0.5), k = 1 - smooth(0.06, 0.16, Math.abs(d - 0.36)), L = 44 + k * 165; return [k, L, L, L * 1.03, 0.45] })
const courtTex = (color) => { const z = mix3(hex3(color), [122, 112, 92], 0.34); return pbr(512, 4, (u, v) => {
  const n = fbm(u, v, 5, 141, 5), f = fbm(u, v, 44, 145, 3), p = fbm(u, v, 5, 149, 5), t = smooth(0.3, 0.7, p), peb = smooth(0.8, 0.9, noise(u, v, 60, 153))
  let c = shade(mix3([158, 128, 90], z, 0.42 + t * 0.34), 0.6 + n * 0.45 + (f - 0.5) * 0.6); c = mix3(c, [186, 174, 152], peb * 0.6)
  return [n * 0.5 + f * 0.5 + peb * 0.4, ...c, 0.95]
}) }
const blank = (S) => typeof OffscreenCanvas === 'undefined' ? Object.assign(document.createElement('canvas'), { width: S, height: S }) : new OffscreenCanvas(S, S)
/** A drawn texture, with bumps where it is lighter. */
function painted(S, k, draw) {
  const c = blank(S), g = c.getContext('2d', { willReadFrequently: true }); draw(g, S)
  const d = g.getImageData(0, 0, S, S).data, H = new Float32Array(S * S); for (let i = 0; i < H.length; i++) H[i] = (d[i * 4] + d[i * 4 + 1] * 2 + d[i * 4 + 2]) / 1020
  return { size: S, map: d, normalMap: normals(H, S, k) }
}
const groundTex = () => painted(1024, 2.2, (g, S) => {
  const r = rng(77), pad = 80, back = blank(S + pad * 2), b = back.getContext('2d')
  b.fillStyle = '#4c6a24'; b.fillRect(0, 0, back.width, back.height); b.globalAlpha = 0.6
  for (let i = 0; i < 60; i++) { b.fillStyle = ['#5f7d2b', '#3f5d1f', '#6d8433', '#75803c'][Math.floor(r() * 4)]; const x = r() * S + pad, y = r() * S + pad, a = 30 + r() * 70; for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) { b.beginPath(); b.arc(x + dx, y + dy, a, 0, 7); b.fill() } }
  // One blur for all patches. The padding keeps the edges matching, so the texture still tiles.
  g.filter = 'blur(26px)'; g.drawImage(back, -pad, -pad); g.filter = 'none'; g.lineCap = 'round'
  for (let i = 0; i < 26000; i++) {
    const x = r() * S, y = r() * S, a = r() * 7, l = 7 + r() * 15; g.globalAlpha = 0.35 + r() * 0.5; g.lineWidth = 0.8 + r() * 1.5
    g.strokeStyle = `hsl(${72 + r() * 26} ${40 + r() * 20}% ${20 + r() * 27}%)`; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + 2, y + Math.sin(a) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke()
  }
  g.globalAlpha = 1
})

/** Every computed texture by name. Only the ground of a zone depends on a color. */
export const RECIPES = {
  ground: groundTex,
  stone: stoneTex,
  cobble: cobbleTex,
  planks: () => woodTex([[96, 66, 40], [156, 116, 74]], 5),
  beam: () => woodTex([[62, 41, 25], [116, 80, 50]], 1),
  bark: () => woodTex([[52, 40, 28], [104, 84, 62]], 1),
  paint: () => woodTex([[190, 186, 180], [245, 242, 236]], 1),
  slate: slateTex,
  rock: rockTex,
  plaster: plasterTex,
  metal: metalTex,
  cloth: clothTex,
  mail: mailTex,
  court: courtTex,
}
