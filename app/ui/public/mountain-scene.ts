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
    vec3 sky = mix(vec3(.22,.44,.66), vec3(.40,.60,.77), south);
    return mix(horizon, sky, smoothstep(-.065, .43, dir.y));
  }
`

export function createSky() {
  let sky = new THREE.Mesh(new THREE.SphereGeometry(45, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: `
      varying vec3 vDirection;
      void main() {
        vDirection = position;
        gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
        gl_Position.z = gl_Position.w;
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
        float sun = max(0., dot(dir, normalize(vec3(-.76,.24,.61))));
        col += vec3(.24,.17,.09)*pow(sun, 16.) + vec3(.76,.62,.36)*pow(sun, 540.);
        // Thin, stationary high cloud. Keep the horizon clear where it meets fog.
        if (dir.y > .005) {
          vec2 p = dir.xz / (dir.y + .045) * vec2(1.3, 3.8);
          float cloud = 0.;
          float weight = .5;
          for (int i=0; i<5; i++) {
            cloud += weight * noise(p);
            p = mat2(1.85, .72, -.72, 1.85) * p;
            weight *= .5;
          }
          col = mix(col, vec3(1.,.977,.94), smoothstep(.35,.72,cloud)*smoothstep(.005,.12,dir.y)*.78);
        }
        gl_FragColor = vec4(col, 1.);
      }
    `,
  }))
  // Draw last so opaque mountain pixels skip the sky fragment shader.
  sky.frustumCulled = false
  sky.renderOrder = 1
  return sky
}

// Break up the flat satellite canopy when zoomed in. Sample
// the winter image and trail mask on the GPU, with one draw for the grove.
function canopy(data: Awaited<ReturnType<typeof loadMountain>>, local: THREE.Texture, overlay: { value: THREE.Texture }) {
  let geometry = new THREE.PlaneGeometry(1, 1)
  let material = new THREE.ShaderMaterial({
    uniforms: { photo: {value:local}, routes: overlay },
    vertexShader: `
      varying vec2 leaf;
      varying float shade;
      uniform sampler2D photo, routes;
      void main() {
        vec3 p = instanceMatrix[3].xyz;
        vec2 tile = p.xz / vec2(${WIDTH},${DEPTH}) + .5;
        float size = instanceMatrix[0][0];
        float d = length(cameraPosition-p);
        float forest = 1.-smoothstep(.36,.59,texture2D(photo,tile).g);
        size *= forest * (1.-smoothstep(.55,1.55,d)) * (1.-texture2D(routes,vec2(tile.x,1.-tile.y)).a);
        p.y += (uv.y-.09)*size;
        p.xz += vec2(viewMatrix[0][0],viewMatrix[2][0])*position.x*size*.52;
        leaf = uv;
        shade = fract(instanceMatrix[0][0]*8.e2);
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      varying vec2 leaf;
      varying float shade;
      void main() {
        float x = abs(leaf.x-.5)*2.;
        float tuft = fract(sin(dot(floor(leaf*vec2(19.,42.)),vec2(32.7,111.2))+shade)*517.87);
        float row = fract(leaf.y*(7.+shade*5.)+x*1.3+tuft*.26+shade);
        if (x > (.55+.24*tuft+.32*row)*(1.-leaf.y*.91) || leaf.y < .075) discard;
        vec3 pine=mix(vec3(.066,.12,.145),vec3(.19,.28,.31),shade);
        vec3 snow=mix(vec3(.46,.56,.67),vec3(.9,.95,1.),shade);
        gl_FragColor=vec4(mix(pine,snow,smoothstep(.33,.82,row)*(.24+leaf.y*.44)*(.47+tuft*.53)),1.);
      }`,
  })
  let grove = new THREE.InstancedMesh(geometry,material,data.lite ? 7100 : 23500)
  let seed = 106
  let random = () => (seed = seed*16807 % 2147483647)/2147483647
  let m = new THREE.Matrix4()
  for (let i=0;i<grove.count;i++) {
    let x=-2.22+random()*2.65, z=-.36+random()*2.39
    let h=.021+random()*.028
    grove.setMatrixAt(i,m.makeScale(h,h,h).setPosition(x,data.grid.surfaceHeight(x,z),z))
  }
  return grove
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
        // Cool the shaded forest and keep warm light on exposed snow.
        c = c * vec3(1.07,1.06,1.04) - vec3(.046,.031,.008);
        if (edge < 0.5) {
          vec3 surface = texture2D(uLocal, tile + 0.5).rgb;
          // Restore a fine snow and forest texture at gondola height using
          // smaller-scale samples of the same winter mosaic.
          if (uFocus<2.1) {
            float closeUp=1.-smoothstep(.35,2.1,distance(vPoint,cameraPosition));
            float detail=texture2D(uLocal,fract(tile*11.7+.38)).g-.52;
            float fine=texture2D(uLocal,fract(tile*47.9+.17)).r-.5;
            float clearing=smoothstep(.31,.76,surface.g+detail*.13+fine*.055);
            vec3 winter=mix(vec3(.128,.23,.273),vec3(.875,.913,.961),clearing);
            winter+=(detail*.115+fine*.081)*(1.24-.62*clearing);
            surface=mix(surface,winter,closeUp*.82);
          }
          surface += (surface - vec3(.49,.42,.32)) * .11;
          surface.b += .028 * (1. - surface.g);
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
          c = mix(c, line.rgb, line.a * mix(.26, 1., smoothstep(.48, 2.7, uFocus)));
        }
        float d = distance(cameraPosition, vPoint);
        float behind = max(d - uFocus - 1.4, 0.0);
        float haze = 1.0 - exp(-0.012*d - behind*(0.08 + 0.105*exp(-vPoint.y)));
        float horizon = smoothstep(1.95, 2.49, edge);
        vec3 sky = airLight(normalize(vPoint-cameraPosition));
        vec3 air = mix(vec3(.55,.67,.80),sky,smoothstep(.32,1.,haze));
        gl_FragColor = vec4(mix(mix(c, air, haze),sky,horizon),1.);
      }
    `,
  })
  let mountain = new THREE.Mesh(terrainGeometry(data.grid.resort, data.grid.resortCells, false), material)
  let region = new THREE.Mesh(terrainGeometry(data.grid.region, data.grid.regionCells, true), material)
  let sky = createSky()
  let grove = canopy(data, local, uniforms.uOverlay)
  mountain.add(grove)
  function dispose() {
    grove.dispose()
    grove.geometry.dispose()
    grove.material.dispose()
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
  return { mountain, region, sky, grove, uniforms, dispose }
}

// The tour uses the same orbit and focus as manual navigation, so dragging
// can take over at any point without a jump or a camera mode change.
export interface View {
  az: number
  el: number
  dist: number
  target: THREE.Vector3
}

export function overview(portrait: boolean, panelHeight = 640): View {
  // Look uphill between Ripper and the gondola, with Stoke at the skyline.
  // Allow for the toolbars on short landscape screens.
  let short = THREE.MathUtils.smoothstep(490 - panelHeight, 0, 115)
  return {
    az: -2.194, el: 0.477, dist: portrait ? 9.1 : 5.4 + 2.5 * short,
    target: new THREE.Vector3(-0.06, 1.3 + 0.32 * short, 0.36),
  }
}

// Base the lens and initial framing on the entire panel. A wrapping legend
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
