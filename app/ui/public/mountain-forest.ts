import * as THREE from './terrain-three.ts'

import { atmosphere } from './mountain-air.ts'
import { breather, DEPTH, EXTENT, SUN, WIDTH, type decodeHeights } from './terrain-data.ts'

type Ground = ReturnType<typeof decodeHeights>

export const FOREST_CELLS = 682
export const LITE_FOREST_CELLS = 256
// The baked grid covers 6 of every 4096 pixels per cell and stops short of the
// far edge by a few metres.
const SPAN = 682 * 6 / 4096

function sequence(seed: number) {
  return () => (seed = seed * 16807 % 2147483647) / 2147483647
}

// Each byte pair is one lidar crown: where it stands in its cell, how tall it is
// and how much sun reaches it. Phones get height and sun, and a hashed position.
export async function plantForest(bytes: Uint8Array, grid: Ground, lite: boolean) {
  let cells = lite ? LITE_FOREST_CELLS : FOREST_CELLS
  let count = cells * cells
  if (bytes.length !== count * (lite ? 1 : 2)) throw new Error('Unexpected forest size')
  let blocks = lite ? 4 : 11
  let random = sequence(2251)
  let groves: number[][] = Array.from({ length: blocks * blocks }, () => [])
  let span = lite ? 1 : SPAN
  let pause = breather()
  for (let i = 0; i < count; i++) {
    if (i % 4096 === 0) await pause()
    let info = bytes[lite ? i : count + i]!
    let size = info >> 2
    if (!size) continue
    let col = i % cells, row = Math.floor(i / cells)
    let place = lite ? 0 : bytes[i]!
    let dx = lite ? 0.2 + 0.6 * random() : (place % 8 + 0.2 + 0.6 * random()) / 8
    let dz = lite ? 0.2 + 0.6 * random() : (place / 8 | 0) / 8 + (0.2 + 0.6 * random()) / 8
    let x = ((col + dx) / cells * span - 0.5) * WIDTH
    let z = ((row + dz) / cells * span - 0.5) * DEPTH
    let height = (lite ? size * 3 : size * 1.5) / 1000
    let block = Math.floor(row / cells * blocks) * blocks + Math.floor(col / cells * blocks)
    // Sun and species share one number: the integer part and a 0-1 remainder.
    groves[block]!.push(x, grid.surfaceHeight(x, z), z, height, (info & 3) + random() * 0.98)
  }
  let shuffled: Float32Array[] = []
  for (let g of groves) {
    if (!g.length) continue
    await pause()
    // Shuffle so that drawing the first part of a grove thins it evenly.
    let n = g.length / 5
    for (let i = n - 1; i > 0; i--) {
      let j = Math.floor(random() * (i + 1))
      for (let k = 0; k < 5; k++) [g[i * 5 + k], g[j * 5 + k]] = [g[j * 5 + k]!, g[i * 5 + k]!]
    }
    shuffled.push(new Float32Array(g))
  }
  return shuffled
}

// Four conifers, narrow like the subalpine firs and hemlocks on Mackenzie. Red
// is snow load, green is light through the branches, alpha is the outline. The
// shader colours them, so one atlas serves green valley and rimed treeline.
function firs() {
  let canvas = document.createElement('canvas')
  let w = 128, h = 256
  canvas.width = w * 4
  canvas.height = h
  let ctx = canvas.getContext('2d')!
  let random = sequence(907)
  ctx.lineCap = 'round'
  function stroke(x: number, y: number, dx: number, dy: number, width: number, snow: number, light: number) {
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.quadraticCurveTo(x + dx * 0.6, y + dy * 0.7, x + dx, y + dy)
    ctx.lineWidth = width
    ctx.strokeStyle = `rgb(${snow * 255},${light * 255},0)`
    ctx.stroke()
  }
  for (let i = 0; i < 4; i++) {
    ctx.save()
    ctx.beginPath()
    ctx.rect(i * w, 0, w, h)
    ctx.clip()
    let mid = (i + 0.5) * w
    let girth = 30 + i * 6
    stroke(mid, h, 0, -h * 0.9, 3, 0, 0.3)
    // Whorls from the bottom up, so upper boughs overlap the shaded ones below.
    for (let j = 0; j < 150; j++) {
      let f = 1 - j / 150
      let y = 12 + f * (h - 24)
      let reach = (3 + girth * Math.pow(f, 0.82)) * (0.62 + 0.5 * random())
      let a = random() * Math.PI
      let dx = Math.cos(a) * reach, droop = (0.22 + 0.3 * random()) * reach
      let front = Math.sin(a)
      stroke(mid, y, dx, droop, 5.5 - 2 * front, 0, 0.22 + 0.4 * front)
      for (let k = 1; k < 5; k++) {
        let t = k / 5
        stroke(mid + dx * t, y + droop * t * t, dx * 0.12 + random() * 5 - 2.5, 4 + random() * 6, 2.4, 0, 0.2 + 0.36 * front)
      }
      if (random() < 0.14) continue
      let load = 0.55 + 0.45 * random()
      stroke(mid + dx * 0.12, y - 1, dx * 0.86, droop * 0.82, 2.4 + 2.8 * random(), load, 0.55 + 0.45 * front)
    }
    stroke(mid, 20, 0, -14, 2.4, 0.9, 1)
    ctx.restore()
  }
  let texture = new THREE.CanvasTexture(canvas)
  // Average colour with coverage so small trees keep their own tone in mipmaps.
  texture.premultiplyAlpha = true
  texture.anisotropy = 4
  return texture
}

// Carry the forest over to the neighbouring slopes. The regional winter image
// already separates dark stands from snow, so this needs no further download.
async function plantNeighbours(photo: CanvasImageSource, grid: Ground) {
  let size = 1024
  let canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  let ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(photo, 0, 0, size, size)
  let { data } = ctx.getImageData(0, 0, size, size)
  let random = sequence(5113)
  let reach = 1.15, spacing = 0.036, blocks = 8
  let groves: number[][] = Array.from({ length: blocks * blocks }, () => [])
  let half = reach * WIDTH
  let steps = Math.floor(2 * half / spacing)
  let pause = breather()
  for (let i = 0; i < steps; i++) {
    await pause()
    for (let j = 0; j < steps; j++) {
      let x = -half + (i + random()) * spacing, z = -half + (j + random()) * spacing
      let away = Math.max(Math.abs(x) / WIDTH, Math.abs(z) / DEPTH)
      if (away < 0.502 || random() > 1 - THREE.MathUtils.smoothstep(away, 0.8, reach)) continue
      let u = Math.floor((x / WIDTH / EXTENT + 0.5) * size), v = Math.floor((z / DEPTH / EXTENT + 0.5) * size)
      let blue = data[(v * size + u) * 4 + 2]!
      if (blue > 112 + random() * 30) continue
      let e = 0.06
      let gx = (grid.height(x + e, z, true) - grid.height(x - e, z, true)) / (2 * e)
      let gz = (grid.height(x, z + e, true) - grid.height(x, z - e, true)) / (2 * e)
      let facing = (SUN[1] - gx * SUN[0] - gz * SUN[2]) / Math.hypot(1, gx, gz)
      let lit = Math.round(3 * THREE.MathUtils.smoothstep(facing, 0.05, 0.5))
      let block = Math.floor(j / steps * blocks) * blocks + Math.floor(i / steps * blocks)
      groves[block]!.push(x, grid.height(x, z, true, true), z, 0.021 + random() * 0.015, lit + random() * 0.98)
    }
  }
  return groves.filter(g => g.length).map(g => new Float32Array(g))
}

export async function plantStands(bytes: Uint8Array, grid: Ground, valley: CanvasImageSource, lite: boolean) {
  let stands = await plantForest(bytes, grid, lite)
  if (!lite) stands.push(...await plantNeighbours(valley, grid))
  return stands
}

export async function createForest(stands: Float32Array[], lite: boolean, overlay: { value: THREE.Texture }, focus: { value: number }, photo: { value: THREE.Texture }) {
  let group = new THREE.Group()
  let atlas = firs()
  // Phones draw one tree for several crowns, so each one covers more ground.
  let wide = lite ? 1.45 : 1
  let material = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    alphaToCoverage: true,
    // Alpha only shapes the outline. Keep the canvas opaque underneath, or the
    // page background shows through the edge of every tree.
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.ZeroFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
    uniforms: { atlas: { value: atlas }, routes: overlay, photo, uFocus: focus, uSpread: { value: wide } },
    vertexShader: `
      attribute vec4 tree;
      attribute float trait;
      uniform sampler2D routes, photo;
      uniform float uSpread;
      varying vec2 leaf;
      varying vec3 vPoint, vRight, vFront;
      varying float lit, tone, cell;
      varying vec4 ground;
      void main() {
        float kind = fract(trait);
        lit = floor(trait)/3.;
        tone = fract(kind*17.);
        cell = floor(kind*4.);
        vec3 root = tree.xyz;
        // Nearby, a younger tree grows beside each surveyed crown.
        if (position.z > .5) {
          float turn = kind*39.;
          root.xz += vec2(cos(turn),sin(turn))*(.0035+.0025*tone);
          cell = mod(cell+1.,4.);
        }
        vec3 right = vec3(viewMatrix[0][0],0.,viewMatrix[2][0]);
        right /= max(length(right),.0001);
        vec3 lens = vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);
        // Lean towards a high camera, so crowns stay full from above.
        float above = clamp(1.-lens.y, 0., 1.);
        vec3 up = normalize(mix(vec3(0.,1.,0.), lens, above*.55));
        float tall = tree.w*(1.02+.24*tone)*(1.-position.z*(.22+.3*tone));
        // Clear trees from under a highlighted run.
        vec2 tile = root.xz/vec2(${WIDTH},${-DEPTH})+.5;
        tall *= 1.-step(.2, texture2D(routes,tile).a);
        // From afar a crown takes on the tone of the stand around it.
        ground = vec4(textureLod(photo, vec2(tile.x,1.-tile.y), 1.5).rgb,
          step(max(abs(tile.x-.5),abs(tile.y-.5)),.49)*${lite ? '(.8*smoothstep(1.,4.' : '(.5*smoothstep(2.,6.'},distance(cameraPosition,root))));
        // One triangle covers the whole outline of a conifer.
        vec2 q = position.xy;
        vPoint = root + right*q.x*tall*.30*uSpread + up*(q.y-.05)*tall;
        leaf = vec2(q.x*.5+.5, q.y);
        vRight = right;
        vFront = vec3(-right.z,0.,right.x);
        if (dot(vFront, cameraPosition-root) < 0.) vFront = -vFront;
        gl_Position = projectionMatrix*viewMatrix*vec4(vPoint,1.);
      }`,
    fragmentShader: `
      ${atmosphere}
      uniform sampler2D atlas;
      uniform float uFocus;
      varying vec2 leaf;
      varying vec3 vPoint, vRight, vFront;
      varying float lit, tone, cell;
      varying vec4 ground;
      void main() {
        if (leaf.x<0. || leaf.x>1. || leaf.y>1.) discard;
        vec2 uv = vec2((cell+leaf.x)*.25, leaf.y);
        vec4 fir = texture2D(atlas, uv);
        float blur = max(fwidth(leaf.y)*256., 1.);
        // Hold the outline together as it shrinks to a few pixels.
        float cover = fir.a*(1.+.22*log2(blur));
        if (cover < .22) discard;
        fir.rgb /= max(fir.a,.01);
        float side = leaf.x*2.-1.;
        vec3 n = normalize(vRight*side*1.5 + vFront*.75 + vec3(0.,.42,0.));
        float rime = smoothstep(1420.,2060.,altitude(vPoint.y)+tone*160.);
        float snow = clamp(fir.r*(.17+1.15*rime) + rime*.5*leaf.y - .03, 0., 1.);
        vec3 needles = mix(vec3(.013,.027,.036), vec3(.030,.042,.040), tone*(1.-rime));
        vec3 albedo = mix(needles, vec3(.88,.91,.95), snow);
        float sun = lit*max(0.,dot(n,SUN)*.86+.14)*(.35+.65*fir.g);
        // Low sun behind a tree lights its frosted edge.
        float glow = lit*.34*smoothstep(.35,1.,abs(side)/(1.05-leaf.y*.9))*max(0.,dot(normalize(vPoint-cameraPosition),SUN)+.35);
        float open = mix(.34,1.,leaf.y)*(.5+.5*fir.g);
        vec3 c = develop(albedo*(sun*SUNLIGHT*1.12 + open*SKYLIGHT*1.35 + .05*SUNLIGHT + glow*SUNLIGHT)*mix(vec3(.90,1.,1.13),vec3(1.),snow));
        c = mix(c, ground.rgb*(.62+.6*leaf.y), ground.a);
        gl_FragColor = vec4(throughAir(c,vPoint,uFocus), smoothstep(.22,.62,cover));
      }`,
  })
  let corners = new THREE.BufferAttribute(new Float32Array([
    -1.12, 0, 0, 1.12, 0, 0, 0, 1.24, 0,
    -1.12, 0, 1, 1.12, 0, 1, 0, 1.24, 1,
  ]), 3)
  let pause = breather()
  let groves: { geometry: THREE.InstancedBufferGeometry; total: number; mesh: THREE.Mesh }[] = []
  for (let data of stands) {
    await pause()
    let geometry = new THREE.InstancedBufferGeometry()
    geometry.setAttribute('position', corners)
    let buffer = new THREE.InstancedInterleavedBuffer(data, 5)
    geometry.setAttribute('tree', new THREE.InterleavedBufferAttribute(buffer, 4, 0))
    geometry.setAttribute('trait', new THREE.InterleavedBufferAttribute(buffer, 1, 4))
    let total = data.length / 5
    geometry.instanceCount = total
    let box = new THREE.Box3()
    let point = new THREE.Vector3()
    for (let i = 0; i < data.length; i += 5) box.expandByPoint(point.fromArray(data, i))
    geometry.boundingSphere = box.expandByScalar(0.05).getBoundingSphere(new THREE.Sphere())
    let mesh = new THREE.Mesh(geometry, material)
    group.add(mesh)
    groves.push({ geometry, total, mesh })
  }
  let quality = 1
  // Thin distant groves, where crowns overlap within a pixel or two.
  function update(camera: THREE.Vector3) {
    let drawn = 0
    for (let { geometry, total } of groves) {
      let { center, radius } = geometry.boundingSphere!
      let d = Math.max(0.1, camera.distanceTo(center) - radius)
      let share = Math.min(1, Math.max(0.3, (lite ? 6 : 4.2) / d)) * quality
      geometry.instanceCount = Math.ceil(total * share)
      let vertices = !lite && quality > 0.6 && d < 2.6 ? 6 : 3
      geometry.setDrawRange(0, vertices)
      drawn += geometry.instanceCount * vertices / 3
    }
    return drawn
  }
  function setQuality(value: number) {
    quality = value
    // Fewer trees stand slightly wider to hold the same canopy.
    material.uniforms.uSpread!.value = wide * (1 + (1 - value) * 0.5)
  }
  function dispose() {
    for (let { geometry } of groves) geometry.dispose()
    atlas.dispose()
    material.dispose()
  }
  return { group, update, setQuality, dispose, total: groves.reduce((sum, g) => sum + g.total, 0) }
}
