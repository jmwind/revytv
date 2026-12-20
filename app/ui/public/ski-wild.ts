import * as T from './terrain-three.ts'
import type { Grid, Rider } from './ski-course.ts'
import { treeMesh } from './ski-forest.ts'
import { snowHeight, type Drop } from './ski-free.ts'
import { challenge } from './ski-challenge.ts'
import { cornice, halfWidth, profile, rocks, runIn, type Park } from './ski-park.ts'
import { modelParts } from './mountain-lifts.ts'
import { wildlife as createWildlife } from './ski-bear.ts'
import { RESORT_LIFTS } from './mackenzie-terrain.ts'
import { latLonToXZ } from './terrain-data.ts'
import { overhead } from './ski-compass.ts'
import { landingShader, snowSurface } from './ski-snow.ts'

export function freeMountain(
  grid: Grid,
  photo: CanvasImageSource,
  drop: Drop,
  lite: boolean,
  powder = false,
) {
  let height = snowHeight(grid)
  let map = overhead(photo)
  let step = 9
  let trunks = new Map<number, Drop>()
  let key = (x: number, z: number) => x * 16384 + z
  function treeAt(x: number, z: number) {
    let a = Math.round(x / step) * step,
      b = Math.round(z / step) * step
    for (let i = -step; i <= step; i += step)
      for (let j = -step; j <= step; j += step) {
        let trunk = trunks.get(key(a + i, b + j))
        if (trunk && (x - trunk.x) ** 2 + (z - trunk.z) ** 2 < 1.35 ** 2) return trunk
      }
  }
  let run = challenge(height, drop, treeAt, powder, true)
  function restart() {
    if (run.result.ending === 'base') {
      let stoke = RESORT_LIFTS.find((l) => l.name === 'The Stoke')!
      let [x, z] = latLonToXZ(...stoke.points.at(-1)!)
      drop = { x: x * 1000, z: z * 1000 }
    }
    map.reset()
    run = challenge(height, drop, treeAt, powder, true)
    return run
  }
  function mount(atlas: T.CanvasTexture, shadow: T.Texture, lightView: T.Matrix4) {
    // A moving patch, finely sampled underfoot and progressively coarser
    // toward the horizon. Keep the same buffers for the entire descent.
    let axis = [0]
    for (let d = 0; d < 720; ) {
      d += d < 16 ? 1 : d < 48 ? 2 : d < 144 ? 6 : lite ? 32 : 18
      axis.push(d)
      axis.unshift(-d)
    }
    let side = axis.length
    let geometry = new T.PlaneGeometry(1, 1, side - 1, side - 1)
    let pos = geometry.getAttribute('position'),
      uv = geometry.getAttribute('uv')
    let mask = document.createElement('canvas')
    mask.width = mask.height = lite ? 384 : 768
    let ctx = mask.getContext('2d')!
    let shade = new T.CanvasTexture(mask)
    shade.flipY = false
    let { field, noise, patch, track, cuts } = snowSurface(geometry, shade, shadow, lightView)
    field.frustumCulled = false
    let radius = lite ? 23 : 33,
      span = radius * 2 * step
    let trees = treeMesh(atlas, (radius * 2 + 1) ** 2)
    trees.instanceMatrix.setUsage(T.DynamicDrawUsage)
    let tree = new T.Matrix4()
    let animals = createWildlife()
    let stunts = stuntLine(
      run.park!,
      height,
      field.material.uniforms.landing!.value,
      noise,
      shadow,
      lightView,
    )
    let wildlife = new T.Group().add(animals.root, stunts.group)
    // Reserve the first run-in and landing, even on a drop inside the glades.
    let lip = run.park!.jump
    let length = Math.hypot(lip.x - drop.x, lip.z - drop.z) || 1
    let alongX = (lip.x - drop.x) / length,
      alongZ = (lip.z - drop.z) / length
    function woods(cx: number, cz: number) {
      trunks.clear()
      let n = 0
      patch.set(cx, cz, span)
      ctx.setTransform(mask.width / span, 0, 0, mask.height / span, mask.width / 2, mask.height / 2)
      ctx.clearRect(-span / 2, -span / 2, span, span)
      ctx.globalAlpha = 0.59
      for (let i = -radius; i <= radius; i++)
        for (let j = -radius; j <= radius; j++) {
          // Hash the fixed cell, so doubling back reveals the same glade.
          let a = cx + i * step,
            b = cz + j * step
          let seed = Math.imul(a, 73856093) ^ Math.imul(b, 19349663)
          function rnd() {
            seed = (Math.imul(seed, 1664525) + 1013904223) | 0
            return (seed >>> 0) / 4294967296
          }
          let x = a + (rnd() - 0.5) * step * 0.88,
            z = b + (rnd() - 0.5) * step * 0.88
          let along = (x - drop.x) * alongX + (z - drop.z) * alongZ
          let across = (x - drop.x) * alongZ - (z - drop.z) * alongX
          if (along > 0 && along < 81 && Math.abs(across) < 6) continue
          if (rnd() > map.cover(x, z) || (x - drop.x) ** 2 + (z - drop.z) ** 2 < 25) continue
          let y = height(x, z)
          let h = (6 + 16 * rnd()) * (1 - T.MathUtils.smoothstep(y, 1350, 1700))
          if (h < 1.8) continue
          trunks.set(key(a, b), { x, z })
          let w = h * (0.31 + rnd() * 0.11),
            species = Math.floor(rnd() * 4)
          tree.makeScale(w, h, species)
          tree.elements[1] = 0.72 + rnd() * 0.36
          tree.setPosition(x, y - h * 0.05, z)
          trees.setMatrixAt(n++, tree)
          ctx.save()
          ctx.translate(x - cx, z - cz)
          ctx.transform(0.42, 0.91, 1, -0.46, 0, 0)
          ctx.drawImage(atlas.image, 256 * species, 0, 256, 640, -w * 0.5, -h * 1.32, w, h * 1.32)
          ctx.restore()
        }
      trees.count = n
      trees.instanceMatrix.needsUpdate = true
      shade.needsUpdate = true
    }
    let lastX = Infinity,
      lastZ = Infinity
    let trailX = new Float32Array(17),
      trailZ = new Float32Array(17)
    let prev = -1
    function update(p: Rider) {
      trees.material.uniforms.skier!.value.set(p.x, p.z)
      animals.update(run.crossing, height)
      stunts.update(p)
      if (Math.abs(p.x - lastX) > 11 || Math.abs(p.z - lastZ) > 11) {
        lastX = Math.round(p.x / 8) * 8
        lastZ = Math.round(p.z / 8) * 8
        let k = 0
        for (let v of axis)
          for (let u of axis) {
            let x = u + lastX,
              z = v + lastZ
            pos.setXYZ(k, x, height(x, z), z)
            uv.setXY(k++, x, z)
          }
        pos.needsUpdate = uv.needsUpdate = true
        geometry.computeVertexNormals()
      }
      if (!patch.z || Math.abs(p.x - patch.x) > 36 || Math.abs(p.z - patch.y) > 36)
        woods(Math.round(p.x / step) * step, Math.round(p.z / step) * step)
      // Express the last few metres of world-space tracks in the current
      // heading's frame. Reproject samples as the skier turns.
      let delta = Math.floor(p.s * 2) - prev
      if (delta > 0) {
        trailX.copyWithin(delta, 0)
        trailZ.copyWithin(delta, 0)
        trailX.fill(p.air || p.lip ? NaN : p.x, 0, delta)
        trailZ.fill(p.z, 0, delta)
        prev += delta
      }
      track.set(p.x, p.z, p.heading)
      cuts.fill(100)
      let ax = Math.cos(p.heading),
        az = Math.sin(p.heading)
      // Fast turns can skip half-metre bins between frames. Interpolate
      // between consecutive contacts, leaving airborne sections untouched.
      let last = p.air || p.lip ? NaN : 0
      let lateral = 0
      for (let i = 0; i <= Math.min(16, prev); i++) {
        let x = trailX[i]! - p.x,
          z = trailZ[i]! - p.z
        let along = 2 * (z * ax - x * az)
        let across = x * ax + z * az
        if (along > last) {
          for (let k = Math.max(0, Math.ceil(last)); k <= Math.min(16, along); k++) {
            cuts[k] = lateral + (across - lateral) * ((k - last) / (along - last))
          }
        }
        last = along
        lateral = across
      }
    }
    return { field, trees, shade, noise, update, wildlife }
  }
  return {
    height,
    get run() {
      return run
    },
    restart,
    mount,
    get drawMap() {
      return map.draw
    },
  }
}
export type FreeMountain = ReturnType<typeof freeMountain>

// Broken basalt shoulders and a row of smaller, jumpable boulders. Bake
// their bases into the hillside when a feature is revealed, in one batch.
function outcrop(park: Park, height: ReturnType<typeof snowHeight>, noise: T.Texture) {
  let stones = [...rocks]
  for (let side of [-1, 1]) {
    for (let i = 0; i < 7; i++) {
      let ridge = Math.sin(i * 8.1 + side)
      stones.push({
        across: side * (4.8 + 0.94 * ridge),
        distance: i * 1.68 - 0.36,
        width: 1.7 + 0.35 * ridge,
        depth: 1.65 + 0.3 * side,
        rise: (4.25 - i * 0.55) * (1 + ridge * 0.24),
      })
      stones.push({
        across: side * (6.8 + 1.2 * ridge),
        distance: i * 1.75 - 1.8,
        width: 1.4,
        depth: 1.4,
        rise: (1.6 - i * 0.21) * (1.2 - ridge * 0.42),
      })
    }
  }
  let stone = new T.SphereGeometry(1, 10, 7)
  let geometry = T.mergeGeometries(stones.map(() => stone))
  let face = stone.index!.count
  let count = stone.getAttribute('position').count
  let pos = geometry.getAttribute('position')
  let src = stone.getAttribute('position')
  stone.dispose()
  let mesh = new T.Mesh(
    geometry,
    new T.ShaderMaterial({
      uniforms: { grain: { value: noise } },
      vertexShader: `varying vec3 world; varying float cap;
    void main(){
      world=position; cap=normal.y;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
      fragmentShader: `varying vec3 world; varying float cap; uniform sampler2D grain;
    void main(){
      vec3 n=normalize(cross(dFdx(world),dFdy(world)));
      vec2 uv=vec2(world.x+.61*world.z,world.y+.32*world.z-.16*world.x);
      float crag=texture2D(grain,uv*vec2(.014,.036)).r;
      float chip=texture2D(grain,uv*.13).b;
      float seam=fract(uv.y*4.8+.46*crag+.25*chip);
      float l=.48+.48*dot(n,normalize(vec3(.56,.73,-.4)));
      vec3 rock=mix(vec3(.074,.092,.15),vec3(.42,.43,.44),.52*l+.33*crag+.24*chip);
      rock*=.7+.3*smoothstep(.03,.28,seam);
      float layer=cap+.33*crag+.13*chip+.23*n.y;
      vec3 snow=mix(vec3(.55,.7,.88),vec3(1.,.99,.96),l)+.08*(crag-.5);
      gl_FragColor=vec4(mix(rock,snow,smoothstep(.82,.92,layer)),1.);
    }`,
    }),
  )
  mesh.frustumCulled = false
  function place() {
    let j = park.jump
    mesh.visible = j.kind !== 'Kicker'
    if (!mesh.visible) return
    let gap = j.kind === 'Boulder gap'
    geometry.setDrawRange(
      gap ? 0 : rocks.length * face,
      (gap ? rocks.length : stones.length - rocks.length) * face,
    )
    for (let i = gap ? 0 : rocks.length; i < (gap ? rocks.length : stones.length); i++) {
      let rock = stones[i]!
      for (let k = 0; k < count; k++) {
        let u = src.getX(k),
          h = src.getY(k),
          v = src.getZ(k)
        let fracture = gap
          ? 1 + 0.068 * Math.sin(u * 7 + v * 5 + i)
          : 1 + (0.18 - 0.12 * h) * Math.sin(6 * u + 5 * v + 3 * h + i)
        let across = rock.across + u * rock.width * fracture
        let d = rock.distance + v * rock.depth * fracture
        let x = j.x - j.dx * d - j.dz * across
        let z = j.z - j.dz * d + j.dx * across
        let y = height(x, z) + rock.rise * (gap ? h : Math.sign(h) * Math.abs(h) ** 0.59 * fracture)
        pos.setXYZ(i * count + k, x, y, z)
      }
    }
    pos.needsUpdate = true
  }
  return { mesh, place }
}

// A single reusable mesh follows each new world-space takeoff. Sample the
// same run-in curve as the physics along its length, including on traverses.
function stuntLine(
  park: Park,
  height: ReturnType<typeof snowHeight>,
  landing: T.Vector3,
  noise: T.Texture,
  shadow: T.Texture,
  lightView: T.Matrix4,
) {
  let group = new T.Group()
  let stone = outcrop(park, height, noise)
  group.add(stone.mesh)
  let body = new T.BoxGeometry(halfWidth * 2, 1, runIn, 32, 1, 24)
  let pos = body.getAttribute('position')
  let local = pos.array.slice()
  body.setAttribute('local', new T.BufferAttribute(local, 3))
  let ramp = new T.Mesh(
    body,
    new T.ShaderMaterial({
      uniforms: {
        landing: { value: landing },
        natural: { value: false },
        grain: { value: noise },
        shadow: { value: shadow },
        lightView: { value: lightView },
      },
      vertexShader: `uniform mat4 lightView; varying vec2 light,world; attribute vec3 local; varying vec3 q;varying vec3 n;
    void main(){light=(lightView*vec4(position,1.)).xy*.5+.5;world=position.xz;q=local;n=normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 light,world; varying vec3 q,n;
    ${landingShader}
    uniform bool natural; uniform sampler2D grain,shadow;
    void main(){
      float x=abs(q.x);
      float grit=fract(sin(dot(floor(q.xz*46.),vec2(37.1,12.8)))*4375.3);
      vec3 c=mix(vec3(.63,.79,.95),vec3(.98,1.,1.),.55+.24*sin(q.z*.6)+.18*grit);
      if(q.y<.499){
        float seam=fract(q.y*7.+.56*sin(q.x*2.3)+.2*grit);
        c=mix(vec3(.13,.18,.26),vec3(.35,.39,.45),seam);
        if(q.y>.29)c=vec3(.76,.85,.97);
      } else if(natural) {
        float wave=texture2D(grain,world*.006).r-.5;
        float fleck=texture2D(grain,world*.075).b-.5;
        float shade=smoothstep(2.,4.4,x);
        c=mix(vec3(.61,.737,.899),vec3(1.,.99,.968),.39+.28*dot(normalize(n),vec3(.6,.6,-.5))-.43*shade+.32*wave);
        c+=fleck*.07;
      } else {
        float stripe=q.z-.53*x;
        float chevron=1.-smoothstep(.24,.3,abs(mod(stripe+.8,1.85)-.925));
        if(x>3.85 || q.z< -5.76)c=vec3(.03,.31,.69);
        else if(x>3.7)c=vec3(.16,.91,1.);
        else if(x<2.4 && stripe<1.45 && stripe> -4.3)c=mix(c,vec3(.025,.45,.95),chevron);
      }
      c*=1.-texture2D(shadow,light).a*vec3(.4,.3,.19);
      gl_FragColor=vec4(landingZone(c*(.9+.1*n.y),world),1.);
    }`,
    }),
  )
  ramp.frustumCulled = false
  group.add(ramp)
  let posts = modelParts()
  for (let side of [-1, 1]) {
    let x = side * halfWidth
    posts.box(0x173355, 0.089, 2.7, 0.089, new T.Vector3(x, 0.99, 0))
    posts.box(0xffb51c, 1.05, 1.53, 0.07, new T.Vector3(x + side * 0.53, 1.58, 0))
    for (let sign of [-1, 1])
      posts.add(
        new T.BoxGeometry(0.45, 0.135, 0.09).rotateZ(-sign * 0.68),
        0x132341,
        new T.Vector3(x + side * 0.53 + sign * 0.16, 1.56, 0),
      )
  }
  let flags = new T.Mesh(posts.build(), new T.MeshPhongMaterial({ vertexColors: true }))
  group.add(flags)
  // Gold, bevelled five-point pickups. The halos and faces share one draw.
  let stars = new T.InstancedMesh(
    new T.PlaneGeometry(2.45, 2.45),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: `varying vec2 q;void main(){
      q=uv*2.-1.;
      vec4 p=modelViewMatrix*instanceMatrix*vec4(0.,0.,0.,1.);
      p.xy+=position.xy; gl_Position=projectionMatrix*p;
    }`,
      uniforms: { clock: { value: 0 } },
      fragmentShader: `varying vec2 q;uniform float clock;
    void main(){
      vec2 p=q;p.x*=1.+.25*sin(clock*4.);
      float a=atan(p.x,p.y);
      float w=abs(mod(a+.6283185,1.256637)-.6283185);
      float r=length(p);
      float edge=r*(cos(w)+sin(w)*1.375);
      float glow=pow(max(0.,1.-length(q)),2.);
      vec3 gold=mix(vec3(1.,.47,.015),vec3(1.,.99,.33),.6+.43*p.y+.16*sin(5.*a));
      if(edge>.54)gold=vec3(1.,.96,.67);
      if(edge>.625)gold=vec3(.81,.36,.015);
      float face=1.-smoothstep(.68,.72,edge);
      gl_FragColor=vec4(mix(vec3(1.,.72,.13),gold,face),max(face,glow*.95));
    }`,
    }),
    park.stars.length,
  )
  stars.frustumCulled = false
  group.add(stars)
  let serial = -1,
    m = new T.Matrix4()
  function update(p: Rider) {
    let j = park.jump
    group.visible = j.active
    if (!j.active) return
    if (serial !== j.serial) {
      serial = j.serial
      stone.place()
      let natural = j.kind === 'Cliff drop'
      flags.visible = j.kind === 'Kicker'
      ramp.visible = j.kind !== 'Boulder gap'
      ramp.material.uniforms.natural!.value = natural
      for (let i = 0; i < pos.count; i++) {
        let across = local[3 * i]!,
          distance = local[3 * i + 2]! + runIn / 2
        let d = distance + (natural ? cornice(across) : 0)
        let x = j.x - j.dx * d - j.dz * across
        let z = j.z - j.dz * d + j.dx * across
        pos.setXYZ(
          i,
          x,
          height(x, z) +
            (local[3 * i + 1]! > 0 ? profile(distance, j.rise, across) + (natural ? 0.012 : 0.055) : -0.4),
          z,
        )
      }
      pos.needsUpdate = true
      body.computeVertexNormals()
      flags.position.set(j.x, height(j.x, j.z) + j.rise, j.z)
      flags.rotation.y = Math.atan2(-j.dx, -j.dz)
      let left = height(j.x + j.dz * halfWidth, j.z - j.dx * halfWidth)
      let right = height(j.x - j.dz * halfWidth, j.z + j.dx * halfWidth)
      flags.rotation.z = Math.atan2(right - left, halfWidth * 2)
    }
    stars.material.uniforms.clock!.value = p.time
    let count = 0
    for (let s of park.stars) if (s.visible) stars.setMatrixAt(count++, m.makeTranslation(s.x, s.y, s.z))
    stars.count = count
    stars.instanceMatrix.needsUpdate = true
  }
  return { group, update }
}
