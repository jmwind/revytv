import * as T from './terrain-three.ts'
import { modelParts } from './mountain-lifts.ts'

const v = (x: number, y: number, z: number) => new T.Vector3(x, y, z)
const ink = 0x121a24,
  charcoal = 0x283242,
  snow = 0xf8f0e7,
  amber = 0xfda747
// White panels take the per-person dye. Helmets, hardware and trousers
// keep their separate finishes. The shader poses upper bodies independently
// of the feet so the skis stay planted during idle weight shifts.
export function outerwear() {
  return new T.ShaderMaterial({
    vertexColors: true,
    uniforms: { time: { value: 0 } },
    vertexShader: `
      uniform float time;
      varying vec3 cloth,n;
      varying float depth;
      void main(){
        vec3 p=position;
        float phase=instanceMatrix[3].x*16.+instanceMatrix[3].z*5.;
        float f=smoothstep(.57,1.42,p.y);
        float turn=.15*f*sin(time*1.12+phase)+.39*smoothstep(1.49,1.6,p.y)*sin(time*.7+phase*1.4);
        mat2 twist=mat2(cos(turn),sin(turn),-sin(turn),cos(turn));
        p.xz=twist*p.xz;
        p.x+=.047*f*sin(time*1.26+phase);
        p.y+=f*.012*cos(time*2.2+phase);
        vec3 a=normal;
        a.xz=twist*a.xz;
        n=mat3(instanceMatrix)*a;
        cloth=color.r>.998&&color.b>.998 ? instanceColor : color;
        cloth*=.61+.39*smoothstep(.03,1.5,p.y);
        vec4 eye=modelViewMatrix*instanceMatrix*vec4(p,1.);
        depth=-eye.z;
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader: `
      varying vec3 cloth,n;
      varying float depth;
      void main(){
        vec3 N=normalize(n);
        float diffuse=clamp(dot(N,vec3(-.43,.52,-.73)),0.,1.);
        float rim=pow(1.-max(0.,N.z),3.)*smoothstep(-.2,.65,N.y-N.x);
        vec3 col=cloth*(vec3(.44,.59,.86)*(.86+.37*N.y)+diffuse*vec3(2.9,1.67,.81));
        col+=rim*vec3(.65,.31,.12);
        col=pow(max(col,vec3(0.)),vec3(.46));
        gl_FragColor=vec4(mix(col,vec3(.96,.75,.64),smoothstep(6.,61.,depth)*.61),1.);
      }`,
  })
}

export function guest(style: number) {
  let { add, box, build } = modelParts()
  let patrol = style === 4
  let shell = 0xffffff,
    legs = [charcoal, 0x897458, 0x212638, 0x303c47, ink][style]!
  function shape(color: number, x: number, y: number, z: number, w: number, h: number, d: number) {
    add(new T.SphereGeometry(1, 10, 7).scale(w, h, d), color, v(x, y, z))
  }
  // Taper each sleeve and trouser leg along its bones. Wrinkle the
  // cross-sections near cuffs and knees, breaking up smooth highlights.
  function section(color: number, a: T.Vector3, b: T.Vector3, r: number, end: number, flat = 1) {
    let length = a.distanceTo(b)
    let g = new T.CylinderGeometry(end, r, length, 10, 8)
    let pos = g.getAttribute('position')
    for (let i = 0; i < pos.count; i++) {
      let y = pos.getY(i),
        x = pos.getX(i),
        z = pos.getZ(i)
      let t = y / length + 0.5
      let fold =
        1 +
        0.073 * Math.sin(t * 22 + x * 13) +
        0.05 * Math.sin(t * 16 + z * 44) +
        0.035 * Math.cos(Math.atan2(z, x) * 4 + t * 9)
      pos.setXYZ(i, x * fold, y, z * flat * fold)
    }
    g.computeVertexNormals()
    let axis = b.clone().sub(a).normalize()
    let right = v(0, 0, 1).cross(axis).normalize()
    g.applyMatrix4(new T.Matrix4().makeBasis(right, axis, new T.Vector3().crossVectors(right, axis)))
    add(g, color, a.clone().lerp(b, 0.5))
  }
  let lean = [0.065, 0.012, 0.135, 0.04, 0.092][style]!
  let shoulder = 1.438 - lean * 0.42
  let coat = style === 1 ? 0.795 : 0.891
  section(shell, v(0, coat, 0.065), v(0, shoulder, -lean), 0.216, 0.236, 0.72)
  shape(shell, 0, shoulder, -lean, 0.244, 0.096, 0.162)
  section(style === 2 ? legs : ink, v(0, coat - 0.014, 0.065), v(0, coat + 0.027, 0.054), 0.217, 0.219, 0.74)
  if (style === 3) section(ink, v(0, 1.23, -lean * 0.47), v(0, 1.365, -lean * 0.85), 0.24, 0.245, 0.78)
  shape(ink, 0, shoulder + 0.104, -lean, 0.12, 0.114, 0.115)
  shape(style === 3 ? ink : shell, 0, shoulder + 0.013, 0.105 - lean, 0.207, 0.105, 0.132)
  let y = shoulder + 0.205,
    z = -lean - 0.046
  shape(ink, 0, y - 0.036, z, 0.116, 0.149, 0.129)
  shape(style === 2 ? shell : style === 0 ? charcoal : snow, 0, y + 0.054, z, 0.142, 0.116, 0.159)
  shape(ink, 0, y + 0.006, z, 0.145, 0.035, 0.166)
  shape(style === 2 ? 0x67b0d9 : amber, 0, y + 0.001, z - 0.12, 0.128, 0.055, 0.086)
  shape(snow, 0, y + 0.028, z - 0.179, 0.088, 0.005, 0.022)
  if (style === 2) shape(snow, 0, y + 0.173, z, 0.053, 0.057, 0.052)
  if (patrol || style === 0 || style === 2) {
    let pack = patrol ? 0xb3131a : style === 0 ? 0x393f43 : 0x39304b
    shape(pack, 0, 1.158, 0.19 - lean * 0.55, 0.164, 0.261, 0.114)
    box(pack, 0.23, 0.35, 0.084, v(0, 1.17, 0.234 - lean * 0.55))
    for (let s of [-1, 1]) {
      box(ink, 0.018, 0.389, 0.032, v(s * 0.106, 1.18, 0.257 - lean * 0.55))
      box(amber, 0.023, 0.037, 0.038, v(s * 0.106, 1.13, 0.257 - lean * 0.55))
    }
    if (!patrol)
      for (let i = 0; i < 2; i++) box(ink, 0.293, 0.027, 0.05, v(0, 1.06 + i * 0.172, 0.246 - lean * 0.55))
  }
  if (patrol)
    for (let depth of [-0.246, 0.29 - lean * 0.55]) {
      box(snow, 0.21, 0.064, 0.044, v(0, 1.207, depth))
      box(snow, 0.064, 0.21, 0.044, v(0, 1.207, depth))
    }
  for (let s of [-1, 1]) {
    let stride = 0.061 * Math.sin(style * 4 + s),
      foot = 0.146 * s
    let knee = v(foot, 0.52, -0.109 - lean * 0.55 + stride)
    section(legs, v(0.101 * s, 0.928, 0.057), knee, 0.12, 0.099)
    shape(legs, knee.x, knee.y, knee.z, 0.104, 0.102, 0.112)
    section(legs, knee, v(foot, 0.192, stride), 0.094, 0.101)
    shape(ink, foot, 0.135, stride, 0.084, 0.113, 0.169)
    box(0x88959c, 0.127, 0.021, 0.077, v(foot, 0.163, 0.078 + stride))
    box(ink, 0.119, 0.032, 1.69, v(foot, 0.033, stride - 0.035))
    box(style % 2 ? amber : shell, 0.116, 0.007, 0.16, v(foot, 0.051, 0.64 + stride))
    box(ink, 0.112, 0.089, 0.122, v(foot, 0.093, 0.18 + stride))
    let arm = v(0.212 * s, shoulder - 0.023, -lean)
    let elbow = v(0.298 * s, shoulder - 0.283, -lean + 0.041)
    let grip = v((0.319 + style * 0.012) * s, 1.09 + 0.103 * Math.sin(s + style * 3), -lean - 0.234)
    shape(shell, arm.x, arm.y, arm.z, 0.091, 0.102, 0.102)
    section(shell, arm, elbow, 0.096, 0.082)
    shape(shell, elbow.x, elbow.y, elbow.z, 0.083, 0.087, 0.081)
    section(style === 3 ? ink : shell, elbow, grip, 0.086, 0.064)
    shape(ink, grip.x, grip.y, grip.z, 0.077, 0.084, 0.084)
    let tip = v(s * 0.411, 0.04, 0.13 + stride)
    let up = grip.clone().sub(tip).normalize()
    let right = v(0, 0, 1).cross(up).normalize()
    let pole = new T.CylinderGeometry(0.009, 0.009, tip.distanceTo(grip), 6)
    pole.applyMatrix4(new T.Matrix4().makeBasis(right, up, new T.Vector3().crossVectors(right, up)))
    add(pole, ink, grip.clone().lerp(tip, 0.5))
    shape(ink, tip.x, 0.1, tip.z, 0.042, 0.009, 0.042)
  }
  return build()
}
