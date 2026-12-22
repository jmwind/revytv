import * as THREE from './terrain-three.ts'

import { atmosphere, noiseShader } from './mountain-air.ts'
import { createForest } from './mountain-forest.ts'
import { panelLens } from './mountain-view.ts'
import { breather, DEPTH, EXTENT, RELIEF, WIDTH, type decodeHeights, type loadMountain } from './terrain-data.ts'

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
      ${atmosphere}
      ${noiseShader}
      void main() {
        vec3 dir = normalize(vDirection);
        vec3 col = airLight(dir);
        float sun = max(0., dot(dir, SUN));
        col += vec3(.24,.17,.09)*pow(sun, 16.) + vec3(.76,.62,.36)*pow(sun, 900.);
        // Thin, stationary high cloud. Keep the horizon clear where it meets haze.
        if (dir.y > .005) {
          vec2 p = dir.xz / (dir.y + .06) * vec2(.9, 2.9);
          float cloud = billow(p + billow(p*.6)*1.3);
          col = mix(col, vec3(.97,.975,.985), smoothstep(.42,.80,cloud)*smoothstep(.01,.16,dir.y)*.62);
        }
        gl_FragColor = vec4(col, 1.);
      }
    `,
  }))
  // Draw after the terrain so opaque mountain pixels skip the sky shader.
  sky.frustumCulled = false
  sky.renderOrder = 1
  return sky
}

// Morning fog lying over the Columbia. A few stacked sheets follow the valley
// floor; each vertex knows its clearance, so the fog thins out against a slope
// instead of cutting across it.
export function createFog(grid: ReturnType<typeof decodeHeights>, lite: boolean, focus: { value: number }) {
  let sheets = lite ? 3 : 7, cells = lite ? 64 : 128
  let positions: number[] = [], traits: number[] = [], indices: number[] = []
  for (let sheet = 0; sheet < sheets; sheet++) {
    let level = (sheet + 0.5) / sheets
    let y = 0.10 + level * 0.34
    let start = positions.length / 3
    let clear: number[] = []
    for (let row = 0; row <= cells; row++) {
      for (let col = 0; col <= cells; col++) {
        let x = (col / cells - 0.5) * WIDTH * EXTENT, z = (row / cells - 0.5) * DEPTH * EXTENT
        // Keep the resort and its village out of the fog.
        let away = Math.max(Math.abs(x) / WIDTH, Math.abs(z) / DEPTH)
        let gap = (y - grid.height(x, z, true)) * THREE.MathUtils.smoothstep(away, 0.48, 1.0)
          * (1 - THREE.MathUtils.smoothstep(away, 1.9, 2.4))
        clear.push(gap)
        positions.push(x, y, z)
        traits.push(gap, level)
      }
    }
    for (let row = 0; row < cells; row++) {
      for (let col = 0; col < cells; col++) {
        let i = row * (cells + 1) + col
        if (Math.max(clear[i]!, clear[i + 1]!, clear[i + cells + 1]!, clear[i + cells + 2]!) <= 0) continue
        indices.push(start + i, start + i + cells + 1, start + i + 1, start + i + cells + 1, start + i + cells + 2, start + i + 1)
      }
    }
  }
  let geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3))
  geometry.setAttribute('trait', new THREE.BufferAttribute(new Float32Array(traits), 2))
  geometry.setIndex(indices)
  let material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { uFocus: focus },
    vertexShader: `
      attribute vec2 trait;
      varying vec3 vPoint;
      varying vec2 vTrait;
      void main() {
        vPoint = position;
        vTrait = trait;
        gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      ${atmosphere}
      ${noiseShader}
      uniform float uFocus;
      varying vec3 vPoint;
      varying vec2 vTrait;
      void main() {
        if (vTrait.x <= 0.) discard;
        vec2 p = vPoint.xz*.55;
        float shape = billow(p + vTrait.y*.35);
        float body = smoothstep(.36 + .20*vTrait.y, .72, shape + .10);
        float a = body*smoothstep(0.,.16,vTrait.x)*${lite ? '.60' : '.38'};
        if (a < .004) discard;
        // Bright tops, blue undersides.
        float rim = billow(p + vTrait.y*.35 + SUN.xz*.09) - shape;
        vec3 c = mix(vec3(.66,.76,.88), vec3(.985,.975,.955), clamp(.30+.62*vTrait.y - rim*2.6, 0., 1.));
        gl_FragColor = vec4(throughAir(c, vPoint, uFocus), a);
      }`,
  })
  let fog = new THREE.Mesh(geometry, material)
  fog.renderOrder = 2
  return fog
}

export async function createMountain(
  data: Awaited<ReturnType<typeof loadMountain>>, overlay: THREE.Texture, groom: THREE.Texture,
  lifts: { shadow: THREE.Texture; fixedShadow: THREE.Texture; projection: THREE.Matrix4 },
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
    uLiftShadow: { value: lifts.shadow }, uFixedShadow: { value: lifts.fixedShadow }, uLightView: { value: lifts.projection },
    uSlope: { value: false }, uSlopeMap: { value: null as THREE.Texture | null },
    uBakedSlope: { value: false }, uFocus: { value: 6.8 },
    uGroom: { value: groom }, uTrees: { value: Number(!!data.forest) },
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
      ${atmosphere}
      ${noiseShader}
      uniform sampler2D uLocal, uValley, uOverlay, uLiftShadow, uFixedShadow, uSlopeMap, uGroom;
      uniform float uTrees;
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
        float away = distance(vPoint,cameraPosition);
        // Give the forest across the valley a grain of separate crowns.
        float wood = 1.-smoothstep(.30,.56,c.b);
        float stand = noise(vPoint.xz*34.)*.6 + noise(vPoint.xz*83.)*.4;
        // Ragged stands at the edge of each clearing hide the 19 m photograph.
        float open = smoothstep(.36,.60,c.b+(stand-.5)*.42);
        c *= mix(1., mix(.70,1.10,open), .8*smoothstep(.22,.34,c.b)*(1.-smoothstep(.72,.86,c.b)));
        c *= 1. + (stand-.5)*mix(.08,1.15,wood)*(1.-smoothstep(4.,17.,away));
        // Fray the shadows between two-metre samples.
        vec2 ragged = away > 1.6 ? vec2(0.) : (vec2(noise(vPoint.xz*420.),noise(vPoint.zx*420.+9.))
          + .6*vec2(noise(vPoint.xz*1100.),noise(vPoint.zx*1100.+5.))-.8)*.0005*(1.-smoothstep(.8,1.6,away));
        if (edge < 0.5) c = mix(texture2D(uLocal, tile + 0.5 + ragged).rgb, c, smoothstep(0.478, 0.5, edge));
        // Read the baked light back: bright means snow, neutral means sunlit.
        float snow = smoothstep(.40,.66,c.b);
        float lit = smoothstep(.74,.97,c.r/max(c.b,.01));
        // Up close the planted trees stand in for the crowns in the photograph.
        // Leave the snow and shade between them.
        float bare = uTrees*(1.-smoothstep(.35,1.35,away))*step(edge,.5);
        vec3 shade = vec3(.565,.665,.825) + (c-.25)*.3;
        c = mix(c, max(c,shade), bare*(1.-snow)*.86);
        snow = max(snow, bare*.8);
        // Rebuild snow tones from brightness, free of image compression tints.
        float bright = dot(c, vec3(.3,.59,.11));
        vec3 clean = mix(vec3(.45,.56,.76), vec3(1.,.985,.955), smoothstep(.48,.98,bright));
        c = mix(c, clean, snow*.85*${data.lite ? '1.' : '(1.-smoothstep(.9,2.6,away))'});
        // Between the planted trees, trade stretched crowns for an even understorey.
        if (uTrees > .5 && edge < .5 && away < 4.) {
          vec3 calm = texture2D(uLocal, tile + .5, 2.6).rgb;
          float twig = noise(vPoint.xz*190.)*.6 + noise(vPoint.xz*430.)*.4;
          c = mix(c, calm*(.52+.5*twig), (1.-snow)*.8*(1.-smoothstep(1.6,4.,away)));
        }
        // Wind-packed drifts, ripples and grain, in kilometres. Each layer fades
        // as its waves approach the size of a pixel.
        if (away < 5.5 && snow > .01) {
          float pixel = away*.0011;
          vec2 w = mat2(.83,.56,-.56,.83)*vPoint.xz;
          float relief = 0.;
          vec2 q = w*vec2(9.,24.);
          vec2 sunStep = mat2(.83,.56,-.56,.83)*SUN.xz;
          relief += (noise(q)-noise(q+sunStep*vec2(.30,.55)))*.62*(1.-smoothstep(.004,.022,pixel));
          q = w*vec2(46.,130.) + noise(w*14.)*2.4;
          relief += (noise(q)-noise(q+sunStep*vec2(.35,.6)))*.60*(1.-smoothstep(.0008,.0040,pixel));
          q = w*vec2(330.,620.) + noise(w*60.)*3.;
          relief += (noise(q)-noise(q+sunStep*vec2(.4,.6)))*.55*(1.-smoothstep(.00018,.0009,pixel));
          c *= 1. - relief*snow*mix(vec3(.10,.08,.05),vec3(.23,.19,.125),lit);
          // Surface hoar catches the sun one crystal at a time.
          vec2 crystal = vPoint.xz*1500.;
          float glint = hash(floor(crystal)+floor(cameraPosition.xz*60.));
          glint = smoothstep(.996,.9995,glint)*(1.-smoothstep(.10,.42,length(fract(crystal)-.5)));
          c += vec3(1.,.96,.88)*glint*lit*snow*.45*(1.-smoothstep(.0003,.0009,pixel));
        }
        if (edge < 0.5) {
          // Corduroy: each pass of the groomer reflects a little differently,
          // with fine ribs once the camera is near enough to resolve them.
          vec4 pass = texture2D(uGroom, uv);
          if (pass.a > .02 && away < 3.4) {
            vec2 along = normalize(pass.rg*2.-1.+.0001);
            float across = dot(vPoint.xz, vec2(-along.y,along.x));
            float lane = across*150.;
            float edgeOfPass = abs(fract(lane)-.5)*2.;
            float ribs = sin(across*4200.)*(1.-smoothstep(.0002,.00062,away*.0011));
            float groomed = pass.a*snow*(1.-smoothstep(1.6,3.4,away));
            c *= 1. + groomed*((step(.5,fract(lane*.5))-.5)*.04 - smoothstep(.88,1.,edgeOfPass)*.075 + ribs*.05);
          }
          // Average four taps so thin cable shadows don't break into beads.
          vec2 texel = vec2(.75,-.75)*${data.lite ? '1./1024.' : '1./2048.'};
          float fixedShade = (texture2D(uFixedShadow, vShadow+texel.xx).a + texture2D(uFixedShadow, vShadow+texel.xy).a
            + texture2D(uFixedShadow, vShadow+texel.yx).a + texture2D(uFixedShadow, vShadow+texel.yy).a)*.25;
          c *= 1. - vec3(.46,.36,.20)*max(texture2D(uLiftShadow, vShadow).a, fixedShade)*(.25+.75*lit);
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
        vec3 seen = throughAir(c, vPoint, uFocus);
        float horizon = smoothstep(1.95, 2.49, edge);
        gl_FragColor = vec4(mix(seen, airLight(normalize(vPoint-cameraPosition)), horizon), 1.);
      }
    `,
  })
  let pause = breather()
  let mountain = new THREE.Mesh(terrainGeometry(data.grid.resort, data.grid.resortCells, false), material)
  let region = new THREE.Mesh(terrainGeometry(data.grid.region, data.grid.regionCells, true), material)
  let sky = createSky()
  await pause()
  let forest = data.forest && await createForest(data.forest, data.lite, uniforms.uOverlay, uniforms.uFocus, uniforms.uLocal)
  await pause()
  let fog = createFog(data.grid, data.lite, uniforms.uFocus)
  function dispose() {
    forest?.dispose()
    fog.geometry.dispose()
    fog.material.dispose()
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
  return { mountain, region, sky, forest, fog, uniforms, dispose }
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
    az: -2.194, el: 0.36, dist: portrait ? 9.1 : 5.9 + 2.5 * short,
    target: new THREE.Vector3(-0.06, 1.42 + 0.26 * short, 0.36),
  }
}

// Base the lens and initial framing on the entire panel. A wrapping legend
// should crop the edges of the viewport without changing magnification.
export function mountainLens(width: number, height: number, panelHeight: number) {
  let { portrait, focal } = panelLens(width, panelHeight)
  return { portrait, fov: THREE.MathUtils.radToDeg(2 * Math.atan(height / (2 * focal))) }
}

export const MIN_ZOOM_DIST = 0.8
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
