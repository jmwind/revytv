import * as T from './terrain-three.ts'
import type { Course, Controls, Grid, Rider } from './ski-course.ts'
import type { FreeMountain } from './ski-wild.ts'
import { createRider } from './ski-rider.ts'
import { forest, markers, treeAtlas } from './ski-forest.ts'
import { mountains, randomSequence, snowfield, snowfall } from './ski-snow.ts'

const { Vector3 } = T

function release(group: T.Group | T.Scene) {
  let geometries = new Set<T.BufferGeometry>()
  let materials = new Set<T.MeshPhongMaterial | T.ShaderMaterial>()
  group.traverse((obj) => {
    if (obj instanceof T.Mesh) {
      geometries.add(obj.geometry)
      materials.add(obj.material)
      if (obj instanceof T.InstancedMesh) obj.dispose()
    }
  })
  for (let g of geometries) g.dispose()
  for (let m of materials) m.dispose()
}

function powder(count: number, deep: boolean) {
  let material = new T.ShaderMaterial({
    transparent: true,
    uniforms: { grain: { value: null } },
    depthWrite: false,
    vertexShader: `
      varying vec2 v;
      varying vec2 offset;
      varying float fade, chip;
      void main(){
        vec4 eye = viewMatrix * vec4(instanceMatrix[3].xyz,1.);
        eye.xy += position.xy*instanceMatrix[0][0];
        chip=instanceMatrix[2][2];
        fade=instanceMatrix[1][1]*smoothstep(1.6,4.4,-eye.z);
        v=uv-0.5;
        offset=instanceMatrix[3].xz*0.057;
        gl_Position=projectionMatrix*eye;
      }
    `,
    fragmentShader: `
      uniform sampler2D grain;
      varying vec2 v;
      varying vec2 offset;
      varying float fade, chip;
      void main(){
        float billow=texture2D(grain,offset+v*0.024).r;
        float frost=texture2D(grain,offset+v*0.142).g;
        float density=1.-smoothstep(0.02,0.49,length(v)+(0.54-billow)*0.17);
        float ice=mix(0.16+0.62*billow+0.22*frost,1.,chip);
        vec3 light=mix(vec3(0.68,0.8,0.95),vec3(1.,1.,1.),clamp(0.18+v.y+0.62*ice+0.46*chip,0.,1.));
        gl_FragColor=vec4(light,density*fade*ice);
      }
    `,
  })
  let mesh = new T.InstancedMesh(new T.PlaneGeometry(1, 1), material, count)
  mesh.frustumCulled = false
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  let particles = Array.from({ length: count }, () => ({
    age: 1,
    pos: new Vector3(),
    vel: new Vector3(),
    size: 0,
    chip: false,
  }))
  let m = new T.Matrix4(),
    random = randomSequence(),
    index = 0,
    carry = 0
  function update(dt: number, p: Rider, right: T.Vector3, forward: T.Vector3, input: Controls, base: T.Vector3) {
    // Throw powder off the outside edge. The light plume hangs behind
    // the rider while heavier chips arc out from the tails.
    let force = (deep ? 0.55 : 0.18) + Math.abs(p.edge) * 0.76 + p.impact * 1.2 + (input.brake ? 0.72 : 0)
    if (!p.air) carry += dt * count * (0.24 + force * 1.24) * Math.min(1, p.speed / 9)
    while (carry >= 1) {
      carry--
      let part = particles[index++ % count]!
      let side = random() < 0.5 + p.edge * 0.29 ? -1 : 1
      part.chip = random() < 0.43
      let kick = (side - 0.47 * p.edge) * (0.65 + random() * 1.75) * (0.37 + force)
      part.pos.copy(base).addScaledVector(right, 0.19 * side).addScaledVector(forward, -0.36 * random())
      part.vel.copy(right).multiplyScalar(kick).addScaledVector(forward, p.speed * (0.18 + 0.32 * random()))
      part.vel.y += 0.78 + random() * (0.65 + force * 1.84)
      part.age = 0
      part.size = part.chip ? 0.023 + random() * 0.058 : (deep ? 0.56 : 0.33) * (0.7 + random() * 0.74)
    }
    let visible = 0
    for (let part of particles) {
      if (part.age >= 1) continue
      part.age = Math.min(1, part.age + dt * (part.chip ? 2.4 : 1.85))
      part.vel.y -= dt * (part.chip ? 9.81 : 4.6)
      part.pos.addScaledVector(part.vel, dt)
      let size = part.size * (part.chip ? 1 : 0.62 + part.age * 2.2)
      let opacity = (1 - part.age) * (part.chip ? 0.98 : count > 200 ? 0.4 : 0.6)
      m.makeScale(size, opacity, Number(part.chip)).setPosition(part.pos)
      mesh.setMatrixAt(visible++, m)
    }
    mesh.count = visible
    mesh.instanceMatrix.needsUpdate = true
  }
  return {
    mesh,
    update,
    reset() {
      carry = 0
      for (let p of particles) p.age = 1
    },
  }
}

type RunLight = {
  sky: T.Mesh<T.PlaneGeometry, T.ShaderMaterial>
  ice: T.Texture
  dress: (rider: ReturnType<typeof createRider>) => void
}

export function skiScene(
  renderer: T.WebGLRenderer,
  grid: Grid,
  valley: T.Texture,
  lite: boolean,
  dawn?: RunLight,
) {
  let distant = dawn ? new T.Scene().add(dawn.sky) : mountains(grid, valley),
    scene = new T.Scene()
  let atlas = treeAtlas()
  let skier = createRider()
  dawn?.dress(skier)
  let snow = powder(lite ? 95 : 215, false)
  let flakes: ReturnType<typeof snowfall> | undefined
  function weather(deep: boolean) {
    if (deep === !!flakes) return
    scene.remove(snow.mesh)
    snow.mesh.geometry.dispose()
    snow.mesh.material.dispose()
    snow.mesh.dispose()
    if (flakes) {
      scene.remove(flakes.mesh)
      flakes.mesh.geometry.dispose()
      flakes.mesh.material.dispose()
      flakes.mesh.dispose()
    }
    flakes = deep ? snowfall(lite) : undefined
    if (flakes) scene.add(flakes.mesh)
    snow = powder((lite ? 95 : 215) * (deep ? 2 : 1), deep)
    scene.add(snow.mesh)
    sun.intensity = deep ? 1.24 : 2.05
    ambient.intensity = deep ? 2.24 : 1.85
    if (dawn) {
      sun.color.setHex(0xffbb77)
      sun.intensity = 4.5
      ambient.color.setHex(0xd5e4ff)
    }
  }
  let camera = new T.PerspectiveCamera(56, 1, 0.18, 1200)
  let far = new T.PerspectiveCamera(56, 1, 2, 48000)
  let sun = new T.DirectionalLight(0xfff1d9, 2.05)
  let ambient = new T.HemisphereLight(0xd9ecff, 0xa6bdd7, 1.85)
  let cast = new T.OrthographicCamera(-4, 4, 4, -4, 0.1, 30)
  let matrix = new T.Matrix4()
  let shadow = new T.WebGLRenderTarget(lite ? 128 : 256, lite ? 128 : 256)
  let character = new T.Group()
  // Rotate about the hips, leaving the travel frame and camera upright.
  let pivot = new T.Group()
  pivot.position.y = 0.85
  skier.root.position.y = -0.85
  pivot.add(skier.root)
  character.add(pivot)
  scene.add(character, sun, ambient, snow.mesh)
  let right = new Vector3(),
    forward = new Vector3(),
    normal = new Vector3(),
    target = new Vector3(),
    back = new Vector3()
  let pose = new T.Matrix4()
  let priorRatio = renderer.getPixelRatio()
  let cleanRun: (() => void) | undefined
  let tracks: (p: Rider) => void
  let surface: T.ShaderMaterial
  let flags: ReturnType<typeof markers> | undefined
  let free: FreeMountain | undefined
  let course: Course
  function explore(mountain: FreeMountain) {
    cleanRun?.()
    free = mountain
    let { field, trees, noise, shade, update, wildlife } = mountain.mount(atlas, shadow.texture, matrix)
    let group = new T.Group()
    group.add(field, trees, wildlife)
    scene.add(group)
    surface = field.material
    tracks = update
    flags = undefined
    cleanRun = () => {
      scene.remove(group)
      release(group)
      noise.dispose()
      shade.dispose()
    }
    snow.reset()
  }
  function select(next: Course) {
    free = undefined
    cleanRun?.()
    course = next
    if (dawn) {
      let dir = course.point(52).sub(course.point(0))
      dawn.sky.material.uniforms.heading!.value = Math.atan2(dir.x, -dir.z)
    }
    let { trees, shade } = forest(course, atlas)
    let { field, noise, carve } = snowfield(course, shade, shadow.texture, matrix, dawn?.ice)
    let group = new T.Group()
    surface = field.material
    tracks = carve
    flags = markers(course)
    group.add(field, trees, flags.mesh)
    scene.add(group)
    cleanRun = () => {
      scene.remove(group)
      release(group)
      noise.dispose()
      shade.dispose()
    }
    snow.reset()
  }
  function resize() {
    let { clientWidth: w, clientHeight: h } = renderer.domElement
    if (!w || !h) return
    camera.aspect = w / h
    renderer.setDrawingBufferSize(w, h, Math.min(priorRatio, Math.sqrt((lite ? 850000 : 2400000) / (w * h))))
  }
  let follow = 0
  function draw(p: Rider, input: Controls, dt: number, preview: boolean) {
    tracks(p)
    let landing = p.landing
    let remaining = p.air && landing.time ? Math.max(0.001, 1 - p.airTime / landing.time) : 0
    surface.uniforms.landing!.value.set(landing.x, landing.z, remaining)
    surface.uniforms.deep!.value = Number(!!flakes)
    if (flakes) flakes.clock.value = p.time
    let base = character.position
    if (free) {
      let ax = Math.cos(p.heading),
        az = Math.sin(p.heading)
      let gx = (free.height(p.x + 1, p.z) - free.height(p.x - 1, p.z)) / 2
      let gz = (free.height(p.x, p.z + 1) - free.height(p.x, p.z - 1)) / 2
      base.set(p.x, p.elevation, p.z)
      forward.set(az, az * gx - ax * gz, -ax).normalize()
      right.set(ax, ax * gx + az * gz, az).normalize()
    } else {
      flags?.advance(p.next)
      course.point(p.s, p.x, base)
      course
        .point(p.s + 2, p.x, forward)
        .sub(course.point(p.s - 2, p.x, back))
        .normalize()
      course
        .point(p.s, p.x + 1, right)
        .sub(base)
        .normalize()
    }
    normal.crossVectors(right, forward).normalize()
    right.crossVectors(forward, normal).normalize()
    pose.makeBasis(right, normal, back.copy(forward).negate())
    character.quaternion.setFromRotationMatrix(pose)
    let pitch = Math.min(0.14, p.air * 0.12)
    let park = free?.run.park
    if (p.lip && park) {
      // Sample behind the boots so the cliff edge never pitches the skis down.
      let heel = park.surface(p.x - 0.45 * Math.sin(p.heading), p.z + 0.45 * Math.cos(p.heading))
      let grade = forward.y / Math.hypot(forward.x, forward.z)
      pitch = Math.atan(grade + (p.lip - heel) / 0.45) - Math.atan(grade)
    }
    skier.root.rotation.set(pitch, free ? 0 : -p.heading, 0, 'YXZ')
    let trick = p.trick
    let turn = trick.direction * Math.PI * 2 * trick.progress ** 2 * (3 - 2 * trick.progress)
    let spin = trick.move.endsWith('360')
    pivot.rotation.set(spin ? 0 : turn, spin ? turn : 0, spin ? 0.22 * Math.sin(turn) : 0, 'YXZ')
    base.y += p.lip + (p.lip ? 0.045 : 0)
    skier.pose(p)
    snow.mesh.material.uniforms.grain!.value = surface.uniforms.noiseTile!.value
    snow.update(dt, p, right, forward, input, base)
    base.y += p.air + (flakes && !p.air ? 0.004 : 0.024)
    // Keep the horizon stable and let the camera follow the turn after the skis.
    if (!p.s) follow = 0
    follow += ((free ? -p.edge * 0.32 : p.heading * 0.56) - follow) * (1 - Math.exp(-dt * 4))
    let portrait = camera.aspect < 0.9
    // Ease both ends of the move, including when the lip drops away in
    // a single frame. Keep short hops tighter than long cliff flights.
    let jumpView = remaining
      ? T.MathUtils.smoothstep(Math.min(p.airTime, landing.time - p.airTime), 0, 0.46)
      : 0
    // Rise alongside the skier for the crossing so the herd stays in view.
    let crossing = free?.run.crossing
    let vault = crossing?.active
      ? jumpView *
        T.MathUtils.smoothstep(crossing.age, 1.75, 2.35) *
        (1 - T.MathUtils.smoothstep(crossing.age, 3.02, 3.74))
      : 0
    // Look down past one shoulder to keep the landing in frame.
    let side = preview ? -0.95 : -follow * 3.5 + jumpView * (portrait ? 2.65 : 3.6) + vault * 1.6
    let distance = (dawn ? 4.12 : preview && !portrait ? 4.48 : 5.48) + Math.min(1, p.speed * 0.037)
    camera.position.copy(base).addScaledVector(forward, -distance).addScaledVector(right, side)
    camera.position.y += (dawn ? 1.48 : 1.93) + jumpView * 1.45 + p.impact * 0.12 + vault * 2.1
    if (free) {
      camera.position.y = Math.max(camera.position.y, free.height(camera.position.x, camera.position.z) + 1.2)
    }
    target.copy(base).addScaledVector(forward, 1.4)
    target.y += (dawn ? 1.12 : preview && portrait ? 0.68 : 1.48) - Math.min(2, p.air) * 0.18
    target.y -= jumpView * 0.54 + vault * 1.7
    target.addScaledVector(right, jumpView * (portrait ? 0.8 : 1.1))
    if (preview && !portrait) target.addScaledVector(right, -0.72)
    camera.lookAt(target)
    camera.rotateZ(-p.edge * 0.035)
    camera.fov = (portrait ? 69 : 55) + p.speed * 0.29
    camera.fov -= vault * (portrait ? 6 : 10)
    camera.updateProjectionMatrix()
    far.position.copy(camera.position)
    far.quaternion.copy(camera.quaternion)
    far.fov = camera.fov
    far.aspect = camera.aspect
    far.updateProjectionMatrix()
    // Shadow map of the posed athlete. Only the character needs this pass.
    sun.position.copy(right).multiplyScalar(7).addScaledVector(forward, -3)
    if (dawn) sun.position.copy(right).multiplyScalar(-4).addScaledVector(forward, 9)
    if (free) sun.position.set(7, 6, -3)
    else sun.position.y = 6
    cast.position.copy(base).add(sun.position)
    cast.lookAt(base)
    cast.updateMatrixWorld()
    matrix.multiplyMatrices(cast.projectionMatrix, cast.matrixWorldInverse)
    renderer.setRenderTarget(shadow)
    renderer.render(character, cast)
    renderer.setRenderTarget(null)
    renderer.render(distant, far)
    renderer.autoClear = false
    renderer.clearDepth()
    try {
      renderer.render(scene, camera)
    } finally {
      renderer.autoClear = true
    }
  }
  function dispose() {
    cleanRun?.()
    release(scene)
    release(distant)
    shadow.dispose()
    atlas.dispose()
    renderer.setPixelRatio(priorRatio)
  }
  return { select, explore, weather, draw, resize, dispose }
}
