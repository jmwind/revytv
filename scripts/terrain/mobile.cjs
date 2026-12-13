// Repack the checked-in DEM and satellite tiles. No GIS downloads needed.
const fs = require('node:fs')
const zlib = require('node:zlib')
const sharp = require('sharp')

const dir = 'public/terrain/'
const dem = zlib.gunzipSync(fs.readFileSync(dir + 'mackenzie.bin'))
const deltas = []
let pos = 0
for (let [cells, stride] of [[320, 4], [512, 4]]) {
  for (let row = 0; row <= cells; row++) {
    let metres = 0, last = 0
    for (let column = 0; column <= cells; column++) {
      metres += dem.readInt16LE(pos)
      pos += 2
      if (row % stride || column % stride) continue
      deltas.push(metres - last)
      last = metres
    }
  }
}
const bytes = Buffer.alloc(deltas.length * 2)
deltas.forEach((value, i) => bytes.writeInt16LE(value, i * 2))
fs.writeFileSync(dir + 'mackenzie-lite.bin', zlib.gzipSync(bytes, {level: 9}))

async function tile(name, width, quality, output) {
  await sharp(dir + name + '.webp').resize(width).webp({quality, effort: 6}).toFile(dir + output + '.webp')
}
// Bake the same four bands as the desktop shader from the original normals.
// A coarse phone grid alone would smooth away short, steep pitches.
async function slopeBands() {
  const { decodeHeights, RELIEF } = await import('../../app/ui/public/terrain-data.ts')
  const { terrainGeometry } = await import('../../app/ui/public/mountain-scene.ts')
  const grid = decodeHeights(Uint8Array.from(dem).buffer)
  const terrain = terrainGeometry(grid.resort, grid.resortCells, false)
  terrain.computeVertexNormals()
  const n = terrain.attributes.normal
  const pixels = Buffer.alloc(n.count * 4)
  for (let i = 0; i < n.count; i++) {
    const slope = Math.atan2(Math.hypot(n.getX(i), n.getZ(i)) / RELIEF, n.getY(i)) * 180 / Math.PI
    if (slope < 30) continue
    const rgb = slope >= 45 ? 0xa33bd4 : slope >= 40 ? 0xf53b36 : slope >= 35 ? 0xfc7a2b : 0xffd62b
    pixels.writeUInt32BE(rgb * 256 + 171, i * 4)
  }
  const size = grid.resortCells + 1
  await sharp(pixels, {raw:{width:size, height:size, channels:4}})
    .webp({lossless:true, effort:6}).toFile(dir + 'slope-bands.webp')
}
Promise.all([
  slopeBands(),
  tile('mackenzie', 768, 50, 'mackenzie-lite'),
  tile('selkirks', 384, 40, 'selkirks-lite'),
  tile('mackenzie', 208, 36, 'preview-lite'),
]).catch(error => { console.error(error); process.exitCode = 1 })
