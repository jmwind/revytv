import * as THREE from './terrain-three.ts'

import { DEPTH, EXTENT, RELIEF, WIDTH, type loadMountain } from './terrain-data.ts'

export function terrainGeometry(heights: Float32Array, size: number, outer: boolean) {
  let scale = outer ? EXTENT : 1
  // Fill final GPU buffers directly. The shaders derive UVs from world position,
  // and only the optional desktop slope overlay needs vertex normals.
  let positions = new Float32Array(heights.length * 3)
  let stride = size + 1
  let margin = outer ? (size - size / EXTENT) / 2 : 0
  let Index = heights.length > 65535 ? Uint32Array : Uint16Array
  let indices = new Index(size * size * 6)
  let end = 0
  for (let row = 0; row <= size; row++) {
    for (let col = 0; col <= size; col++) {
      let i = row * stride + col
      positions[i * 3] = (col / size - 0.5) * WIDTH * scale
      positions[i * 3 + 1] = heights[i]!
      positions[i * 3 + 2] = (row / size - 0.5) * DEPTH * scale
      if (row === size || col === size) continue
      // Leave an opening for the denser resort mesh.
      if (outer && col >= margin && col < size - margin && row >= margin && row < size - margin) continue
      // Match the diagonal used by surfaceHeight for ski contact.
      indices[end++] = i
      indices[end++] = i + stride
      indices[end++] = i + 1
      indices[end++] = i + stride
      indices[end++] = i + stride + 1
      indices[end++] = i + 1
    }
  }
  let geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geo.setIndex(new THREE.BufferAttribute(indices.subarray(0, end), 1))
  geo.setDrawRange(0, end)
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

export function createMountain(
  data: Awaited<ReturnType<typeof loadMountain>>, overlay: THREE.Texture,
  lifts: { shadow: THREE.Texture; projection: THREE.Matrix4 },
) {
  let texture = (image: ImageBitmap | HTMLImageElement) => {
    let t = new THREE.Texture(image)
    // Use the original north-up rows for both HTML images and ImageBitmaps.
    t.flipY = false
    t.anisotropy = data.lite ? 2 : 8
    t.needsUpdate = true
    return t
  }
  let local = texture(data.local)
  let valley = texture(data.valley)
  let uniforms = {
    uLocal: { value: local }, uValley: { value: valley }, uOverlay: { value: overlay },
    uLiftShadow: { value: lifts.shadow }, uLightView: { value: lifts.projection },
    uSlope: { value: false }, uSlopeMap: { value: null as THREE.Texture | null },
    uBakedSlope: { value: false }, uFocus: { value: 6.8 },
  }
  // All imagery and canvas overlays are already display-encoded. Blend them
  // in the same space, independent of the dashboard's light/dark theme.
  let material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
      uniform mat4 uLightView;
      varying vec2 vShadow;
      varying vec3 vPoint;
      varying vec3 vNormal;
      void main() {
        vPoint = position;
        vShadow = (uLightView * vec4(position, 1.)).xy * .5 + .5;
        vNormal = normal;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      ${skyLight}
      uniform sampler2D uLocal, uValley, uOverlay, uLiftShadow, uSlopeMap;
      varying vec2 vShadow;
      uniform bool uSlope, uBakedSlope;
      uniform float uFocus;
      varying vec3 vPoint;
      varying vec3 vNormal;
      void main() {
        vec2 p = vPoint.xz / vec2(${WIDTH}, -${DEPTH});
        vec2 uv = p + 0.5;
        float edge = max(abs(p.x),abs(p.y));
        vec2 tile = vec2(p.x, -p.y);
        vec3 c = texture2D(uValley, tile / 5.0 + 0.5).rgb;
        if (edge < 0.5) {
          vec3 surface = texture2D(uLocal, tile + 0.5).rgb;
          c = mix(surface, c, smoothstep(0.458, 0.5, edge));
          c *= 1. - vec3(.32, .27, .21) * texture2D(uLiftShadow, vShadow).a;
          if (uBakedSlope) {
            vec4 band = texture2D(uSlopeMap, uv);
            c = mix(c, band.rgb, band.a);
          } else if (uSlope) {
            // Undo the presentation relief for the actual ground angle.
            float deg = degrees(atan(length(vNormal.xz) / ${RELIEF}, max(vNormal.y,0.001)));
            if (deg >= 30.0) {
              vec3 ramp = deg >= 45.0 ? vec3(.64,.23,.83) : deg >= 40.0 ? vec3(.96,.23,.21)
                : deg >= 35.0 ? vec3(1.,.55,.12) : vec3(.99,.84,.17);
              c = mix(c, ramp, 0.67);
            }
          }
          vec4 line = texture2D(uOverlay, uv);
          // Soften the map strokes when a single trail fills the foreground.
          c = mix(c, line.rgb, line.a * mix(.36, 1., smoothstep(.25, 1.25, uFocus)));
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
  let mountain = new THREE.Mesh(terrainGeometry(data.grid.resort, data.grid.resortCells, false), material)
  let region = new THREE.Mesh(terrainGeometry(data.grid.region, data.grid.regionCells, true), material)
  let sky = createSky()
  function dispose() {
    sky.geometry.dispose()
    sky.material.dispose()
    mountain.geometry.dispose()
    region.geometry.dispose()
    local.dispose()
    valley.dispose()
    if ('close' in data.local) data.local.close()
    if ('close' in data.valley) data.valley.close()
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
  // A visitor can take over inside the normal zoom limit during a close pass.
  let dist = THREE.MathUtils.clamp(view.dist * factor, Math.min(view.dist, MIN_ZOOM_DIST), MAX_ZOOM_DIST)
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
