import * as T from './terrain-three.ts'
import type { Course } from './ski-course.ts'
import { border, margin, randomSequence } from './ski-snow.ts'
import { modelParts } from './mountain-lifts.ts'

// Paint four evergreen silhouettes at load time. Branches grow in whorls,
// with dark hanging needles and asymmetric shelves of wind-packed snow.
function firs() {
  let canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 640
  let ctx = canvas.getContext('2d')!,
    rand = randomSequence()
  ctx.lineCap = 'round'
  function branch(x: number, y: number, dx: number, dy: number, width: number, color: string) {
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.quadraticCurveTo(x + dx * 0.64, y + dy * 0.98, x + dx, y + dy)
    ctx.lineWidth = width
    ctx.strokeStyle = color
    ctx.stroke()
  }
  for (let i = 0; i < 4; i++) {
    let mid = i * 256 + 128
    branch(mid, 632, 0, -602, 7, '#3d3936')
    for (let j = 0; j < 180; j++) {
      let f = (180 - j) / 180
      let x = mid + Math.sin(f * 6 + i) * 4,
        y = 24 + f * 527
      let a = j * 2.4 + rand() * 0.5,
        side = Math.cos(a)
      let w = 11 + Math.pow(f, 0.78) * (76 + i * 6)
      let dx = side * w * (0.56 + rand() * 0.53),
        dy = (0.1 + rand() * 0.45) * w
      let sun = Math.sin(a) > 0.18
      let tint = sun ? '#31505a' : '#152e39'
      branch(x, y, dx, dy, 5, tint)
      for (let k = 0; k < 13; k++) {
        let t = k / 13,
          xx = x + dx * t,
          yy = y + dy * t * (1.48 - 0.48 * t)
        let size = (3 + rand() * w * 0.25) * (1.2 - t * 0.61)
        branch(xx, yy, side * size * 0.65, size, size * 0.58, tint)
        for (let m = 0; m < 4; m++)
          branch(xx + rand() * 9 - 5, yy, side * (4 + rand() * 12), size * rand() + 6, 1.6, tint)
      }
      if (rand() < 0.23) continue
      let thick = 2 + rand() * (5 + i * 1.8)
      for (let k = 0; k < 10; k++) {
        let t = k / 10,
          xx = x + dx * t,
          yy = y + dy * t * (1.48 - 0.48 * t)
        let width = thick * (1 + rand() * 0.88) * (1.3 - t * 0.55)
        branch(xx, yy, dx * 0.15, dy * 0.093, width, sun ? '#9db6cd' : '#587387')
        branch(xx, yy - width * 0.29, dx * 0.14, dy * 0.082, width * 0.65, sun ? '#faf6ec' : '#b3c9dd')
      }
    }
    branch(mid, 34, 0, -24, 3, '#e4eef8')
  }
  return canvas
}

export function treeMesh(atlas: T.CanvasTexture, count: number) {
  let geometry = new T.PlaneGeometry(1, 1)
  let material = new T.ShaderMaterial({
    uniforms: { atlas: { value: atlas }, skier: { value: new T.Vector2() } },
    vertexShader: `
      varying vec2 vUv;
      uniform vec2 skier;
      varying float haze, brightness;
      void main(){
        vec3 origin = instanceMatrix[3].xyz;
        vec3 right = vec3(viewMatrix[0][0],0.,viewMatrix[2][0]);
        vec3 p=origin+normalize(right)*position.x*instanceMatrix[0][0];
        p.y+=(position.y+.5)*instanceMatrix[1][1];
        vUv=vec2((uv.x+instanceMatrix[2][2])*.25,uv.y);
        float d=distance(cameraPosition,origin);
        // Clear the chase camera as it swings past a trunk.
        vec2 eye= cameraPosition.xz-origin.xz;
        if (length(eye)<6.6 && dot(eye,skier-origin.xz)<0.) p=origin;
        haze=smoothstep(32.,435.,d);
        brightness=instanceMatrix[0][1];
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      varying float haze,brightness;
      uniform sampler2D atlas;
      void main(){
        vec4 col=texture2D(atlas,vUv);
        if(col.a<.43)discard;
        gl_FragColor=vec4(mix(col.rgb*brightness,vec3(.65,.76,.85),haze),1.);
      }
    `,
  })
  let trees = new T.InstancedMesh(geometry, material, count)
  trees.frustumCulled = false
  return trees
}

export function forest(course: Course, atlas: T.CanvasTexture) {
  let rand = randomSequence(),
    count = Math.floor(course.length * course.route.trees * 1.75)
  let map = document.createElement('canvas')
  map.width = 512
  map.height = course.length > 1100 ? 4096 : 2048
  let ctx = map.getContext('2d')!
  ctx.scale(map.width / (border * 2), map.height / (course.length + margin * 2))
  ctx.translate(border, margin)
  let trees = treeMesh(atlas, count)
  let matrix = new T.Matrix4()
  for (let i = 0; i < count; i++) {
    let s = rand() * (course.length + 40) - 12,
      side = rand() < 0.5 ? -1 : 1
    let x = side * (course.route.width + 3 + rand() ** 1.35 * 38)
    let p = course.point(s, x)
    let h = (5 + rand() ** 1.6 * 19) * (0.95 + 0.15 * Math.sin(s * 0.042)) * (p.y > 1600 ? 0.72 : 1)
    let w = h * (0.34 + rand() * 0.18),
      species = Math.floor(rand() * 4)
    matrix.makeScale(w, h, species)
    matrix.elements[1] = 0.72 + rand() * 0.34
    matrix.setPosition(p.x, p.y - h * 0.045, p.z)
    trees.setMatrixAt(i, matrix)
    // Cast long, soft-edged silhouettes across the piste.
    ctx.save()
    ctx.translate(x, s)
    ctx.transform(0.33, 1, 0.99, -0.47, 0, 0)
    ctx.globalAlpha = 0.66
    ctx.drawImage(atlas.image, 256 * species, 0, 256, 640, -w * 0.5, -h * 1.34, w, h * 1.34)
    ctx.restore()
  }
  let shade = new T.CanvasTexture(map)
  shade.flipY = false
  return { trees, shade }
}

export function treeAtlas() {
  return new T.CanvasTexture(firs())
}

export function markers(course: Course) {
  let gates: T.BufferGeometry[] = []
  let white = 0xfffdfa
  for (let [i, gate] of course.gates.entries()) {
    let { add, box, build } = modelParts()
    let color = i % 2 ? 0xf42d28 : 0x1264d7
    for (let side of [-1, 1]) {
      let point = (x: number, y: number) => {
        let p = course.point(gate.s, gate.x + side * (gate.radius + x))
        p.y += y
        return p
      }
      let right = point(1, 0).sub(point(0, 0))
      let yaw = Math.atan2(-right.z, right.x)
      for (let x of [0, 1.2]) {
        add(new T.CylinderGeometry(0.036, 0.04, 2.48, 6), color, point(x, 1.18))
        add(new T.CylinderGeometry(0.043, 0.043, 0.32, 6), white, point(x, 0.62))
      }
      box(color, 1.25, 1.12, 0.041, point(0.6, 1.77), yaw)
      box(white, 1.26, 0.092, 0.052, point(0.6, 1.31), yaw)
      for (let v of [-1, 1]) {
        add(new T.BoxGeometry(0.45, 0.147, 0.062).rotateZ(v * 0.63), white, point(0.56, 1.83 + v * 0.12), yaw)
      }
    }
    gates.push(build())
  }
  let { add, box, build } = modelParts()
  let s = course.length,
    mid = course.point(s),
    dir = course.point(s, 1).sub(mid)
  let yaw = Math.atan2(-dir.z, dir.x)
  for (let x of [-course.route.width, course.route.width]) {
    add(new T.CylinderGeometry(0.3, 0.31, 8, 8), 0x174d91, course.point(s, x).add(new T.Vector3(0, 3, 0)))
  }
  for (let i = 0; i < 2; i++)
    for (let x = -course.route.width; x < course.route.width; x++) {
      box(
        (x + i) % 2 ? white : 0x17283c,
        1.01,
        1,
        0.18,
        mid
          .clone()
          .addScaledVector(dir, x + 0.5)
          .add(new T.Vector3(0, 5 + i, 0)),
        yaw,
      )
    }
  let indicesPerGate = gates[0]!.index!.count
  gates.push(build())
  let geometry = T.mergeGeometries(gates)
  for (let g of gates) g.dispose()
  let mesh = new T.Mesh(geometry, new T.MeshPhongMaterial({ vertexColors: true, shininess: 3 }))
  // Remove a crossed gate before it can pass between the camera and skier.
  return {
    mesh,
    advance(next: number) {
      geometry.setDrawRange(next * indicesPerGate, Infinity)
    },
  }
}
