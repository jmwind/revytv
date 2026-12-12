import * as THREE from 'three'

import { TERRAIN_BBOX } from './mackenzie-terrain.ts'

// Kilometres, with north along -Z. See scripts/terrain for the georeferencing.
export const WIDTH = 7.998
export const DEPTH = 7.787
const RELIEF = 1.12
const REGION = 320
const RESORT = 512
const EXTENT = 5

export function latLonToXZ(lat: number, lon: number): [number, number] {
  let u = (lon - TERRAIN_BBOX.west) / (TERRAIN_BBOX.east - TERRAIN_BBOX.west)
  let v = (TERRAIN_BBOX.north - lat) / (TERRAIN_BBOX.north - TERRAIN_BBOX.south)
  return [(u - 0.5) * WIDTH, (v - 0.5) * DEPTH]
}

export function decodeHeights(bytes: ArrayBuffer) {
  let data = new DataView(bytes)
  let index = 0
  function decode(cells: number) {
    let heights = new Float32Array((cells + 1) ** 2)
    let metres = 0
    for (let i = 0; i < heights.length; i++) {
      if (i % (cells + 1) === 0) metres = 0
      metres += data.getInt16(index, true)
      index += 2
      heights[i] = (metres - 440) * RELIEF / 1000
    }
    return heights
  }
  let region = decode(REGION)
  let resort = decode(RESORT)
  function height(x: number, z: number, outer = false) {
    let local = !outer && Math.abs(x) <= WIDTH/2 && Math.abs(z) <= DEPTH/2
    let grid = local ? resort : region
    let size = local ? RESORT : REGION
    let scale = local ? 1 : EXTENT
    let u = THREE.MathUtils.clamp(0.5 + x / (WIDTH * scale), 0, 1) * size
    let v = THREE.MathUtils.clamp(0.5 + z / (DEPTH * scale), 0, 1) * size
    let col = Math.min(size - 1, Math.floor(u))
    let row = Math.min(size - 1, Math.floor(v))
    let a = row * (size + 1) + col
    let b = a + size + 1
    return THREE.MathUtils.lerp(
      THREE.MathUtils.lerp(grid[a]!, grid[a+1]!, u - col),
      THREE.MathUtils.lerp(grid[b]!, grid[b+1]!, u - col),
      v - row,
    )
  }
  // Keep the shared edge exactly on the coarse mesh, even after quantization.
  for (let i = 0; i <= RESORT; i++) {
    let t = i / RESORT - 0.5
    for (let side of [0, 1]) {
      resort[side * RESORT * (RESORT+1) + i] = height(t * WIDTH, (side-0.5) * DEPTH, true)
      resort[i * (RESORT+1) + side * RESORT] = height((side-0.5) * WIDTH, t * DEPTH, true)
    }
  }
  // Fast terrain line of sight for labels. Avoid raycasting the entire mesh
  // for each label on every frame of an orbit.
  function hidden(from: THREE.Vector3, to: THREE.Vector3) {
    let steps = Math.ceil(from.distanceTo(to) / 0.012)
    for (let i = 1; i < steps; i++) {
      let t = i / steps
      let x = from.x + (to.x - from.x) * t
      let z = from.z + (to.z - from.z) * t
      if (height(x,z) > from.y + (to.y - from.y) * t + 0.012) return true
    }
    return false
  }
  return { region, resort, height, hidden }
}

async function loadHeights(signal: AbortSignal) {
  let response = await fetch('/terrain/mackenzie.bin', { signal })
  if (!response.ok || !response.body) throw new Error('Missing terrain data')
  let stream = response.body.pipeThrough(new DecompressionStream('gzip'))
  return decodeHeights(await new Response(stream).arrayBuffer())
}

export async function loadMountain(signal: AbortSignal) {
  async function photo(name: string) {
    let image = new Image()
    image.src = '/terrain/' + name + '.webp'
    await image.decode()
    return image
  }
  let name = window.matchMedia('(max-width: 720px)').matches ? 'mackenzie-mobile' : 'mackenzie'
  let [grid, local, valley] = await Promise.all([loadHeights(signal), photo(name), photo('selkirks')])
  return { grid, local, valley }
}

function geometry(heights: Float32Array, outer: boolean) {
  let size = outer ? REGION : RESORT
  let scale = outer ? EXTENT : 1
  let geo = new THREE.PlaneGeometry(WIDTH * scale, DEPTH * scale, size, size)
  geo.rotateX(-Math.PI/2)
  let positions = geo.getAttribute('position')
  for (let i = 0; i < positions.count; i++) positions.setY(i, heights[i]!)
  if (outer) {
    // Leave an opening for the much denser resort grid.
    let indices = geo.getIndex()!.array
    let margin = (REGION - REGION/EXTENT) / 2
    let end = 0
    for (let i = 0; i < size*size; i++) {
      let x = i % size, y = Math.floor(i / size)
      if (x >= margin && x < size-margin && y >= margin && y < size-margin) continue
      indices.copyWithin(end, i*6, i*6+6)
      end += 6
    }
    geo.setDrawRange(0, end)
  } else {
    geo.computeVertexNormals()
  }
  return geo
}

// Render the winter horizon in world space so it moves with the camera pitch.
// Share its colour with the terrain fog to hide the finite edge of the valley.
const skyLight = `
  vec3 airLight(vec3 dir) {
    float south = clamp(dir.z * 0.5 + 0.5, 0.0, 1.0);
    vec3 horizon = mix(vec3(.89,.91,.93), vec3(1.,.95,.87), south);
    vec3 sky = mix(vec3(.48,.61,.72), vec3(.69,.75,.79), south);
    return mix(horizon, sky, smoothstep(-.035, .235, dir.y));
  }
`

function createSky() {
  let sky = new THREE.Mesh(new THREE.SphereGeometry(45, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: `
      varying vec3 vDirection;
      void main() {
        vDirection = position;
        gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vDirection;
      ${skyLight}
      float hash(vec2 p) {
        vec3 q = fract(p.xyx * vec3(.1031,.1030,.0973));
        q += dot(q, q.yzx + 33.33);
        return fract((q.x + q.y) * q.z);
      }
      float noise(vec2 p) {
        vec2 i = floor(p), u = fract(p);
        u = u*u*(3. - 2.*u);
        return mix(mix(hash(i), hash(i+vec2(1,0)), u.x),
                   mix(hash(i+vec2(0,1)), hash(i+1.), u.x), u.y);
      }
      void main() {
        vec3 dir = normalize(vDirection);
        vec3 col = airLight(dir);
        // Thin, stationary high cloud. Keep the horizon clear where it meets fog.
        if (dir.y > .005) {
          vec2 p = dir.xz / (dir.y + .045) * vec2(.84, 1.72);
          float cloud = 0.;
          float weight = .5;
          for (int i=0; i<5; i++) {
            cloud += weight * noise(p);
            p = mat2(1.85, .72, -.72, 1.85) * p;
            weight *= .5;
          }
          col = mix(col, vec3(1.,.977,.94), smoothstep(.39,.78,cloud)*smoothstep(.005,.135,dir.y)*.52);
        }
        gl_FragColor = vec4(col, 1.);
      }
    `,
  }))
  // Draw last so opaque mountain pixels skip the sky fragment shader.
  sky.renderOrder = 1
  return sky
}

export function createMountain(data: Awaited<ReturnType<typeof loadMountain>>, overlay: THREE.Texture) {
  let texture = (image: HTMLImageElement) => {
    let t = new THREE.Texture(image)
    t.anisotropy = 8
    t.needsUpdate = true
    return t
  }
  let local = texture(data.local)
  let valley = texture(data.valley)
  let uniforms = {
    uLocal: { value: local }, uValley: { value: valley }, uOverlay: { value: overlay },
    uSlope: { value: false }, uFocus: { value: 6.8 },
  }
  // All imagery and canvas overlays are already display-encoded. Blend them
  // in the same space, independent of the dashboard's light/dark theme.
  let material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
      varying vec3 vPoint;
      varying vec3 vNormal;
      void main() {
        vPoint = position;
        vNormal = normal;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      ${skyLight}
      uniform sampler2D uLocal, uValley, uOverlay;
      uniform bool uSlope;
      uniform float uFocus;
      varying vec3 vPoint;
      varying vec3 vNormal;
      void main() {
        vec2 p = vPoint.xz / vec2(${WIDTH}, -${DEPTH});
        vec2 uv = p + 0.5;
        float edge = max(abs(p.x),abs(p.y));
        vec3 c = texture2D(uValley, p / 5.0 + 0.5).rgb;
        if (edge < 0.5) {
          vec3 surface = texture2D(uLocal, uv).rgb;
          c = mix(surface, c, smoothstep(0.458, 0.5, edge));
          if (uSlope) {
            // Undo the presentation relief for the actual ground angle.
            float deg = degrees(atan(length(vNormal.xz) / ${RELIEF}, max(vNormal.y,0.001)));
            if (deg >= 30.0) {
              vec3 ramp = deg >= 45.0 ? vec3(.64,.23,.83) : deg >= 40.0 ? vec3(.96,.23,.21)
                : deg >= 35.0 ? vec3(1.,.55,.12) : vec3(.99,.84,.17);
              c = mix(c, ramp, 0.67);
            }
          }
          vec4 line = texture2D(uOverlay, uv);
          c = mix(c, line.rgb, line.a);
        }
        float d = distance(cameraPosition, vPoint);
        float behind = max(d - uFocus - 1.4, 0.0);
        float haze = 1.0 - exp(-0.012*d - behind*(0.08 + 0.105*exp(-vPoint.y)));
        float horizon = smoothstep(1.95, 2.49, edge);
        vec3 sky = airLight(normalize(vPoint-cameraPosition));
        vec3 air = mix(vec3(.61,.70,.79),sky,smoothstep(.32,1.,haze));
        gl_FragColor = vec4(mix(mix(c, air, haze),sky,horizon),1.);
      }
    `,
  })
  let mountain = new THREE.Mesh(geometry(data.grid.resort, false), material)
  let region = new THREE.Mesh(geometry(data.grid.region, true), material)
  let sky = createSky()
  function dispose() {
    sky.geometry.dispose()
    sky.material.dispose()
    mountain.geometry.dispose()
    region.geometry.dispose()
    local.dispose()
    valley.dispose()
    material.dispose()
  }
  return { mountain, region, sky, uniforms, dispose }
}

// The tour uses the same orbit and focus as manual navigation, so dragging
// can take over at any point without a jump or a camera mode change.
export interface View {
  az: number
  el: number
  dist: number
  target: THREE.Vector3
}

export function overview(portrait: boolean): View {
  return {
    az: portrait ? -1.56 : -2.17, el: 0.203, dist: portrait ? 9.1 : 8.1,
    target: new THREE.Vector3(-0.06, 0.94, 0.52),
  }
}

// Base the lens and initial bearing on the entire panel. A wrapping legend
// should crop the edges of the viewport without changing magnification.
export function mountainLens(width: number, height: number, panelHeight: number) {
  let referenceHeight = Math.max(1, panelHeight - 36)
  let aspect = width / referenceHeight
  let degrees = THREE.MathUtils.clamp(52 - 8 * aspect, 34, 43)
  // Leave at least 34 degrees horizontally even on a tall fullscreen phone.
  let focalLength = Math.min(
    referenceHeight / (2 * Math.tan(THREE.MathUtils.degToRad(degrees / 2))),
    width / (2 * Math.tan(THREE.MathUtils.degToRad(17))),
  )
  return {
    portrait: aspect < 1.28,
    fov: THREE.MathUtils.radToDeg(2 * Math.atan(height / (2 * focalLength))),
  }
}

export const MIN_ZOOM_DIST = 1.25
const MAX_ZOOM_DIST = 16

export function zoomView(view: View, home: View, factor: number) {
  let dist = THREE.MathUtils.clamp(view.dist * factor, MIN_ZOOM_DIST, MAX_ZOOM_DIST)
  // Keep local detail centred until we pull past the overview. Then gradually
  // bring the resort back into frame regardless of the last focus or pan.
  let start = Math.max(home.dist, view.dist)
  if (dist > start) {
    view.target.lerp(home.target, (dist - start) / (MAX_ZOOM_DIST - start))
  } else if (view.dist === MAX_ZOOM_DIST && factor > 1) {
    // A user can still pan at maximum distance, then pull back to recover.
    view.target.lerp(home.target, Math.min(1, (factor - 1) / 0.2))
  }
  view.dist = dist
}

export function wheelZoom(deltaY: number, mode: number, height: number, pinch: boolean) {
  let pixels = deltaY * (mode === 1 ? 16 : mode === 2 ? height : 1)
  return Math.exp(THREE.MathUtils.clamp(pixels * (pinch ? 0.01 : 0.0016), -0.25, 0.25))
}

// Translate in camera right/up coordinates so a drag follows the pointer
// even when facing the back bowls or looking straight down.
export function panView(view: View, dx: number, dy: number, height: number, fov: number) {
  let scale = 2 * view.dist * Math.tan(THREE.MathUtils.degToRad(fov / 2)) / height
  let { az, el, target } = view
  let depth = dy * Math.sin(el)
  target.x -= (dx * Math.cos(az) + depth * Math.sin(az)) * scale
  target.y += dy * Math.cos(el) * scale
  target.z += (dx * Math.sin(az) - depth * Math.cos(az)) * scale
  target.x = THREE.MathUtils.clamp(target.x, -WIDTH / 2, WIDTH / 2)
  // The valley floor is in front of the orbit centre. Allow aiming below
  // its elevation to bring the base into the middle of a low-angle view.
  target.y = THREE.MathUtils.clamp(target.y, -0.8, 2.8)
  target.z = THREE.MathUtils.clamp(target.z, -DEPTH / 2, DEPTH / 2)
}

export function flight(from: View, home: View) {
  // Sweep up the front face, past the Stoke and around the north side of
  // the summit, then pull back into the valley. Angles unwrap across north.
  let offset = Math.round((from.az - home.az) / (2*Math.PI)) * 2*Math.PI
  let poses = [
    [from.az - offset, from.el, from.dist],
    [-1.84, 0.29, 5.4],
    [-2.12, 0.31, 3.25],
    [-2.88, 0.32, 2.65],
    [-3.75, 0.34, 2.2],
    [-4.8, 0.41, 2.45],
    [-5.93, 0.39, 3.5],
    [-7.18, 0.33, 5.9],
    [home.az - 2*Math.PI, home.el, home.dist],
  ]
  let orbit = new THREE.CatmullRomCurve3(poses.map(p => new THREE.Vector3(...p)), false, 'catmullrom', 0.4)
  let targets = new THREE.CatmullRomCurve3([
    from.target.clone(), new THREE.Vector3(0,1.36,0.57), new THREE.Vector3(0.88,1.74,0.22),
    new THREE.Vector3(1.48,1.87,0.29), new THREE.Vector3(1.99,2.08,0.7),
    new THREE.Vector3(2.05,2.11,0.78), new THREE.Vector3(1.35,1.91,0.83),
    new THREE.Vector3(0.4,1.47,0.65), home.target.clone(),
  ], false, 'catmullrom', 0.4)
  return (t: number): View => {
    let { x, y, z } = orbit.getPoint(t)
    return { az: x + offset, el: y, dist: z, target: targets.getPoint(t) }
  }
}
