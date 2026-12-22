// Pack the elevation grids. bake.py lights the imagery and plants the forest.
const fs = require('node:fs')
const zlib = require('node:zlib')
const read = name => new Float32Array(fs.readFileSync(process.argv[2] + '/geo-' + name + '.bin').buffer)
const clamp = v => Math.max(0, Math.min(1, v))
const mix = (a, b, t) => a + (b - a) * t
const ramp = (a, b, v) => clamp((v - a) / (b - a))
function sample(data, u, v) {
  const n = Math.sqrt(data.length)
  const x = Math.max(0, Math.min(n - 1.001, u * n - 0.5))
  const y = Math.max(0, Math.min(n - 1.001, v * n - 0.5))
  const i = Math.floor(y) * n + Math.floor(x)
  return mix(mix(data[i], data[i+1], x%1), mix(data[i+n], data[i+n+1], x%1), y%1)
}
const regional = read('far-dtm')
const ground = read('near-dtm')
const valleyHeight = (u, v) => sample(regional, 0.4 + u / 5, 0.4 + v / 5)
const edge = (u, v) => Math.min(u, v, 1-u, 1-v)

// Both meshes use ground elevations. Quantize to metres and delta-code rows.
const heights = []
for (const n of [320, 512]) {
  for (let y = 0; y <= n; y++) {
    let last = 0
    for (let x = 0; x <= n; x++) {
      const u = x/n, v = y/n
      let h = sample(regional, u, v)
      if (n === 512) {
        let local = sample(ground, u, v)
        // Match each segment of the 64-cell opening in the regional mesh.
        const at = (i, j) => Math.round(valleyHeight(i/64, j/64))
        const a = Math.floor(x/8), b = Math.floor(y/8)
        const rim = mix(mix(at(a,b), at(a+1,b), x%8/8), mix(at(a,b+1), at(a+1,b+1), x%8/8), y%8/8)
        h = mix(rim, local > 400 ? local : valleyHeight(u, v), ramp(0, 0.024, edge(u,v)))
      }
      if (!(h > 350 && h < 3500)) throw Error('Invalid elevation at ' + [x,y])
      heights.push(Math.round(h)-last)
      last = Math.round(h)
    }
  }
}
const bytes = Buffer.alloc(heights.length*2)
heights.forEach((delta,i) => bytes.writeInt16LE(delta, i*2))
fs.writeFileSync('public/terrain/mackenzie.bin', zlib.gzipSync(bytes, {level:9}))
