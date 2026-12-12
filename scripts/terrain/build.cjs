// Offline map bake. The browser only needs the two textures and the elevation grid.
const fs = require('node:fs')
const zlib = require('node:zlib')
const sharp = require('sharp')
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
const surface = read('near-dsm')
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

function bake(near) {
  const n = near ? 4096 : 2048
  const step = 7880 * (near ? 1 : 5) / n
  const [red,green,blue] = ['red','green','blue'].map(band => read((near ? 'snow-' : 'winter-') + band))
  const rgb = Buffer.alloc(n*n*3)
  const elevation = new Float32Array(n*n)
  // The surface model supplies real canopy heights, including individual tree
  // crowns and trail clearings. Only use those for illumination, never slope.
  for (let i=0; i<n*n; i++) {
    const u = (i%n+0.5)/n, v = (Math.floor(i/n)+0.5)/n
    elevation[i] = near ? (ground[i] || valleyHeight(u,v)) : sample(regional,u,v)
  }
  // Trace winter sunlight from the south, casting long shadows over the bowls.
  const shadow = new Float32Array(n*n)
  for (let y=n-2; y>=0; y--) {
    for (let x=1; x<n; x++) {
      const i = y*n+x
      const horizon = j => elevation[j] + Math.max(shadow[j], near ? Math.max(0, Math.min(36, surface[j]-elevation[j])) * 0.68 : 0)
      shadow[i] = Math.max(0, mix(horizon(i+n),horizon(i+n-1),0.48) - step*0.64 - elevation[i])
    }
  }
  for (let y=0; y<n; y++) {
    for (let x=0; x<n; x++) {
      const i = y*n+x, u = (x+0.5)/n, v = (y+0.5)/n
      const r = sample(red,u,v), g = sample(green,u,v), b = sample(blue,u,v)
      const signal = (r+g+b)/3
      // Compress the large brightness range between February snow and firs.
      const photo = Math.pow(signal/9000, 0.59)
      const tint = (b-r)/(signal+400)
      const dx = (elevation[i+(x<n-1?1:0)]-elevation[i-(x?1:0)])/(step*2)
      const dz = (elevation[i+(y<n-1?n:0)]-elevation[i-(y?n:0)])/(step*2)
      const slope = Math.hypot(dx,dz)
      const h = elevation[i]
      const valid = near && ground[i] > 400 && surface[i] > 400
      const canopy = valid ? ramp(0.8,11,surface[i]-h) : 0
      const sunlight = clamp((0.64 + dx*0.48 - dz)*0.85/Math.sqrt(1+slope*slope))
      const shade = ramp(0,near?4:18,shadow[i])
      const sun = sunlight*(1-shade)
      const cliff = ramp(0.78,1.65,slope)*ramp(1650,1900,h)
      let snow = ramp(0.21,0.84,photo)
      if (valid) {
        // Recover snow in shaded clearings without erasing the satellite texture.
        snow = mix(snow,1,0.58*ramp(0.16,0.48,photo) + 0.32*ramp(1650,2050,h))
        snow *= 1-canopy*0.9
      }
      const crisp = near ? clamp(0.5 + (surface[i]-(surface[i+n-1]||surface[i]))*0.07) : 0.5
      const albedo = 0.63 + 0.27*Math.min(1.18,photo) + 0.1*snow
      const white = (0.69 + 0.38*sun + 0.1*Math.sqrt(sun) - 0.07*shade)*albedo*(1-cliff*0.58)
      const forest = 0.09 + 0.42*photo + 0.09*sun - 0.05*shade + canopy*(crisp-0.45)*0.22
      const l = mix(forest,white,snow)
      const cool = clamp(0.14 + 0.52*tint + 0.54*shade - 0.6*sun)
      const warmth = (1-cool)*sun
      const col = [
        l*(0.92+0.12*snow+0.05*warmth-0.15*cool),
        l*(1.06-0.055*snow-0.03*cool),
        l*(0.98+0.055*snow-0.10*warmth+0.16*cool),
      ]
      for (let k=0;k<3;k++) {
        const value = col[k]
        rgb[i*3+k] = Math.round(255*clamp(value<0.87?value:0.87+0.13*(1-Math.exp(-(value-0.87)*7))))
      }
    }
  }
  const map = sharp(rgb, {raw:{width:n,height:n,channels:3}})
  if (!near) return map.webp({quality:76,effort:5}).toFile('public/terrain/selkirks.webp')
  return Promise.all([
    map.clone().webp({quality:80,effort:5}).toFile('public/terrain/mackenzie.webp'),
    map.clone().resize(2048).webp({quality:81,effort:5}).toFile('public/terrain/mackenzie-mobile.webp'),
    map.clone().resize(640).webp({quality:74}).toFile('public/terrain/preview.webp'),
  ])
}
bake(false).then(() => bake(true))
