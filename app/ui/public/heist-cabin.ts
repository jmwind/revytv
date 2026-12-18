import * as T from './terrain-three.ts'
import { modelParts } from './mountain-lifts.ts'

// Close-up cabin for the station. Sweep a rounded rectangle up through
// the sill, smoked glass and roof, keeping the vertical window ribs on it.
export function firstCabin(peaks: T.Texture) {
  let frame = modelParts()
  const rubber = 0x141d25,
    honey = 0xffaf21,
    chrome = 0xa2abb2
  const v = (x: number, y: number, z: number) => new T.Vector3(x, y, z)
  function width(y: number) {
    return 1.36 + 0.29 * Math.sin(0.07 + (Math.PI * y) / 2.92)
  }
  function point(t: number, y: number) {
    let w = width(y)
    let x = Math.cos(t),
      z = Math.sin(t)
    let round = (n: number) => Math.sign(n) * Math.pow(Math.abs(n), 0.46)
    return v(w * round(x), y, 0.89 * w * round(z))
  }
  function tube(path: T.Vector3[], radius: number, tint: number) {
    frame.add(new T.TubeGeometry(new T.CatmullRomCurve3(path), path.length * 2, radius, 8), tint, v(0, 0, 0))
  }
  function band(y: number, radius: number, tint: number) {
    tube(
      Array.from({ length: 49 }, (_, i) => point((i * Math.PI) / 24, y)),
      radius,
      tint,
    )
  }
  for (let y of [0.09, 0.76, 2.72, 2.85]) band(y, 0.064, rubber)
  band(0.21, 0.094, honey)
  band(0.69, 0.042, honey)
  band(2.81, 0.09, honey)
  band(2.91, 0.048, chrome)
  for (let i = 0; i < 4; i++) {
    let angle = i * Math.PI * 0.5
    for (let a of [-0.61, 0, 0.61]) {
      tube(
        Array.from({ length: 9 }, (_, j) => point(angle + a, 0.11 + 0.346 * j)),
        a ? 0.056 : 0.024,
        a ? honey : rubber,
      )
    }
  }
  frame.add(new T.CylinderGeometry(1, 1, 0.07, 32).scale(1.52, 1, 1.32), rubber, v(0, 2.9, 0))
  for (let x of [-0.79, 0.79]) {
    frame.box(rubber, 0.172, 0.19, 2.1, v(x, 3, 0))
    frame.box(chrome, 0.06, 0.082, 2.03, v(x, 3.11, 0))
    for (let i = -2; i < 3; i++) frame.box(0xffd47e, 0.077, 0.036, 0.162, v(x + i * 0.105, 0.42, 1.373))
  }
  frame.box(rubber, 1.79, 0.17, 0.29, v(0, 3.16, 0))
  tube([v(0, 3.21, 0), v(1.1, 3.41, 0), v(1.12, 4.19, 0), v(0, 4.48, 0)], 0.097, chrome)
  frame.box(rubber, 0.4, 0.17, 1.17, v(0, 4.55, 0))
  for (let sign of [-1, 1]) {
    // Side protection rails and roof seals.
    for (let y of [0.27, 0.44, 0.61]) {
      frame.box(chrome, 0.063, 0.04, 1.91, v(sign * 1.61, y, 0))
    }
    frame.box(rubber, 0.072, 0.48, 0.08, v(sign * 1.63, 0.46, 0.81))
    frame.box(rubber, 0.072, 0.48, 0.08, v(sign * 1.63, 0.46, -0.81))
  }
  let body = new T.Group()
  let metal = new T.MeshPhongMaterial({ vertexColors: true, shininess: 55, specular: 0xffd7a7 })
  metal.emissive.setHex(0x161008)
  body.add(new T.Mesh(frame.build(), metal))
  let glass = new T.PlaneGeometry(1, 1, 80, 26)
  let pos = glass.getAttribute('position')
  for (let i = 0; i < pos.count; i++) {
    let p = point((-(i % 81) * Math.PI) / 40, 2.89 - Math.floor(i / 81) * 0.108)
    pos.setXYZ(i, p.x, p.y, p.z)
  }
  glass.computeVertexNormals()
  let tint = new T.ShaderMaterial({
    uniforms: { peaks: { value: peaks } },
    vertexShader: `
      varying vec3 p,N;
      void main(){p=(modelMatrix*vec4(position,1.)).xyz; N=normal;
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      varying vec3 p,N;
      uniform sampler2D peaks;
      void main(){
        vec3 V=normalize(p-cameraPosition);
        vec3 r=reflect(V,normalize(N));
        vec3 ridge=texture2D(peaks,vec2(.55+.43*r.x,.46+.73*r.y)).rgb;
        float edge=pow(1.-abs(dot(V,normalize(N))),2.);
        float glass=smoothstep(.87,.91,p.y)*(1.-smoothstep(2.8,2.96,p.y));
        vec3 cabin=mix(vec3(.045,.073,.106),vec3(.98,.59,.085),.39*step(p.y,.81));
        vec3 reflected=vec3(.03,.079,.115)+ridge*vec3(.54,.61,.7)*(.86+.61*edge);
        reflected+=vec3(.16,.19,.22)*smoothstep(.92,1.,r.y);
        gl_FragColor=vec4(mix(cabin,reflected,glass),1.);
      }`,
  })
  body.add(new T.Mesh(glass, tint))
  return body
}
