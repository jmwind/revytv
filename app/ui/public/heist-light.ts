import { modelParts } from './mountain-lifts.ts'
import * as T from './terrain-three.ts'

// These are owned by the game, across retries and chapter changes. Keep
// playing with flat base colours if a texture arrives late or can't load.
export function morning() {
  let pending: (() => void)[] = []
  function load(name: string, base: string) {
    let c = document.createElement('canvas')
    c.width = c.height = 1
    let ctx = c.getContext('2d')!
    ctx.fillStyle = base
    ctx.fillRect(0, 0, 1, 1)
    let texture = new T.Texture<HTMLCanvasElement | HTMLImageElement>(c)
    texture.needsUpdate = true
    let img = new Image()
    img.decoding = 'async'
    img.fetchPriority = 'low'
    img.onload = () => {
      texture.dispose()
      texture.image = img
      texture.needsUpdate = true
    }
    texture.addEventListener('dispose', () => {
      img.onload = null
    })
    pending.push(() => {
      img.src = '/heist/' + name + '.avif'
    })
    return texture
  }
  let peaks = load('summit', '#efc6ac')
  let wood = load('sutton', '#805137')
  let ice = load('powder', '#c7d3e6')
  ice.wrapS = ice.wrapT = T.RepeatWrapping
  ice.anisotropy = 4
  wood.anisotropy = 8
  return {
    fetchTextures() {
      for (let begin of pending.splice(0)) begin()
    },
    peaks,
    wood,
    ice,
    dispose() {
      for (let t of [peaks, wood, ice]) t.dispose()
    },
  }
}
export type Morning = ReturnType<typeof morning>

// Distant environment at infinity, projected from the camera rays. Match
// the azimuth to the run once so the mountain stays fixed through turns.
export function horizon(art: Morning, plaza: boolean) {
  let material = new T.ShaderMaterial({
    depthWrite: false,
    uniforms: { peaks: { value: art.peaks }, heading: { value: 0 } },
    vertexShader: `
      varying vec3 ray;
      void main(){
        vec3 eye=vec3(position.x/projectionMatrix[0][0],position.y/projectionMatrix[1][1],-1.);
        ray=eye*mat3(viewMatrix);
        gl_Position=vec4(position.xy,1.,1.);
      }`,
    fragmentShader: `
      uniform sampler2D peaks;
      uniform float heading;
      varying vec3 ray;
      void main(){
        vec3 d=normalize(ray);
        float a=atan(d.x,-d.z)-heading;
        a=atan(sin(a),cos(a));
        vec2 t=vec2(${plaza ? '.395' : '.43'}+a*.39, ${plaza ? '.335' : '.544'} + asin(d.y)*.96);
        t.x=1.-abs(mod(t.x,2.)-1.);
        vec3 col=texture2D(peaks,clamp(t,.001,.999)).rgb;
        col=mix(col,vec3(.25,.45,.67),smoothstep(.94,1.24,t.y));
        gl_FragColor=vec4(col,1.);
      }`,
  })
  let sky = new T.Mesh(new T.PlaneGeometry(2, 2), material)
  sky.frustumCulled = false
  sky.renderOrder = -5
  return sky
}

// Warm grazing light on fabric, with a finer weave on the hero's jacket.
// Material instances are shared by many parts of the articulated skier.
function alpenglow(root: T.Group) {
  root.traverse((obj) => {
    if (!(obj instanceof T.Mesh)) return
    let mat: T.MeshPhongMaterial = obj.material
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader =
        'varying vec3 weave;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `
        #include <begin_vertex>
        weave=position;
      `,
        )
      shader.fragmentShader =
        'varying vec3 weave;\n' +
        shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          `
        float rim=pow(1.-max(dot(normal,normalize(vViewPosition)),0.),2.);
        float sunEdge=smoothstep(-.25,.8,dot(normal,vec3(-.74,.64,-.21)));
        float fleece=fract(sin(dot(floor(weave*345.),vec3(7.12,36.8,2.5)))*43758.);
        outgoingLight*=.93+.14*fleece;
        outgoingLight+=rim*(vec3(.042,.059,.103)+sunEdge*vec3(1.45,.68,.23));
        #include <opaque_fragment>
      `,
        )
    }
  })
}

// Orthographic actor silhouettes. One small texture covers the near lane,
// including moving skis and poles. The snow shader softens their edges.
export function laneLight(art: Morning, lite: boolean) {
  let size = lite ? 512 : 1024
  let map = new T.WebGLRenderTarget(size, size, { depthBuffer: false })
  let cast = new T.OrthographicCamera(-11, 11, 6, -6, 0.1, 80)
  let focus = new T.Vector3()
  let project = new T.Matrix4()
  let shadow = new T.ShaderMaterial({
    vertexShader: `void main(){
      vec4 p=vec4(position,1.);
      #ifdef USE_INSTANCING
        p=instanceMatrix*p;
      #endif
      gl_Position=projectionMatrix*modelViewMatrix*p;
    }`,
    fragmentShader: 'void main(){gl_FragColor=vec4(1.);}',
  })
  let ground = new T.Mesh(
    new T.PlaneGeometry(100, 138),
    new T.ShaderMaterial({
      uniforms: {
        ice: { value: art.ice },
        silhouette: { value: map.texture },
        sunView: { value: project },
        texel: { value: 1 / size },
      },
      vertexShader: `
      varying vec3 world;
      varying vec2 light;
      uniform mat4 sunView;
      void main(){
        world=(modelMatrix*vec4(position,1.)).xyz;
        light=(sunView*vec4(world,1.)).xy*.5+.5;
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
      fragmentShader: `
      varying vec3 world;
      varying vec2 light;
      uniform float texel;
      uniform sampler2D silhouette,ice;
      void main(){
        vec2 p=world.xz;
        float d=distance(world,cameraPosition);
        float fade=1.-smoothstep(.42,.495,max(abs(light.x-.5),abs(light.y-.5)));
        vec2 q=vec2(.64,.36)*texel;
        float shade=(texture2D(silhouette,light+q).a+texture2D(silhouette,light-q).a+
          texture2D(silhouette,light+vec2(q.y,-q.x)).a+texture2D(silhouette,light+vec2(-q.y,q.x)).a)*.25*fade;
        float coarse=texture2D(ice,p*.112).g;
        float fine=texture2D(ice,p*.358+coarse*.018).r;
        float relief=.9*(coarse-.815)+.47*(fine-.75);
        // Skate tracks, low sunlight, fence shadows and the loading deck.
        vec2 trail=p*.68;
        float cuts=abs(fract(trail.x+.14*sin(trail.y*1.8)+.13*sin(trail.x*16.+trail.y))-.5);
        relief-=(1.-smoothstep(.004,.027,abs(cuts-.133)))*.09*(1.-smoothstep(6.,20.,d));
        float lane=smoothstep(-6.,.4,p.x+2.*cos(p.y*.41))*(1.-smoothstep(4.8,7.,abs(p.x)));
        float sun=lane*(1.-smoothstep(39.,45.,-p.y))*(1.-shade);
        vec3 iceBlue=vec3(.57,.67,.82)-shade*vec3(.17,.16,.107);
        vec3 snow=mix(iceBlue,vec3(1.,.889,.735),sun)+relief;
        snow+=vec3(1.,.6,.2)*smoothstep(.87,1.,fine)*.24*sun;
        float fence=abs(p.x)-7.35;
        float shadowLine=abs(fence-.34*sign(p.x));
        snow*=1.-(1.-smoothstep(43.,45.,-p.y))*(.29*(1.-smoothstep(.0,.15,abs(fence)))+.17*(1.-smoothstep(.2,.39,shadowLine)));
        float apron=p.y+51.-.274*p.x;
        float booth=1.-smoothstep(10.,15.,abs(p.x+2.));
        snow*=1.-.36*booth*(1.-smoothstep(5.,12.,abs(apron-1.)));
        if(abs(apron)<6.2 && abs(p.x+2.)<12.){
          float ribs=smoothstep(.25,.44,abs(fract(apron*13.)-.5));
          ribs=mix(ribs,.29,smoothstep(.26,.65,fwidth(apron)*13.));
          float seam=step(.485,abs(fract((p.x+.274*p.y)*.5)-.5));
          float frost=smoothstep(3.55,6.25,abs(apron)+relief*2.6);
          vec3 rubber=vec3(.136,.172,.211)+relief*.36+.053*ribs-.066*seam;
          snow=mix(rubber,snow,frost);
        }
        gl_FragColor=vec4(mix(snow,vec3(.88,.73,.69),smoothstep(8.,70.,d)*.51),1.);
      }`,
    }),
  )
  ground.rotation.x = -Math.PI / 2
  ground.position.z = -24
  function draw(renderer: T.WebGLRenderer, actors: T.Scene, y: number) {
    focus.set(0, 0, -y - 5)
    cast.position.set(-7, 11, -y - 27)
    cast.lookAt(focus)
    cast.updateMatrixWorld()
    project.multiplyMatrices(cast.projectionMatrix, cast.matrixWorldInverse)
    actors.overrideMaterial = shadow
    renderer.setRenderTarget(map)
    try {
      renderer.render(actors, cast)
    } finally {
      renderer.setRenderTarget(null)
      actors.overrideMaterial = null
    }
  }
  return {
    ground,
    draw,
    dispose() {
      shadow.dispose()
      map.dispose()
    },
  }
}

// Kit's copper plait, helmet trim, ski pack and compression cords follow
// the head and chest joints. Merge the small fittings per joint.
export function dress(rider: ReturnType<typeof import('./ski-rider.ts').createRider>) {
  let trim = modelParts()
  const v = (x: number, y: number, z: number) => new T.Vector3(x, y, z)
  const strap = 0x0d1119,
    thread = 0x818b90,
    leather = 0x9b5830
  function cord(points: T.Vector3[], r: number, color: number) {
    trim.add(new T.TubeGeometry(new T.CatmullRomCurve3(points), points.length * 3, r, 6), color, v(0, 0, 0))
  }
  function mount(parent: T.Group) {
    parent.add(new T.Mesh(trim.build(), new T.MeshPhongMaterial({ vertexColors: true, shininess: 19 })))
  }
  for (let s of [-1, 1]) {
    cord(
      [
        v(0.055 * s, 0.027, 0.257),
        v(0.131 * s, 0.086, 0.255),
        v(0.138 * s, 0.31, 0.235),
        v(0.099 * s, 0.407, 0.217),
      ],
      0.009,
      strap,
    )
    cord([v(0.085 * s, 0.095, 0.297), v(-0.079 * s, 0.187, 0.315), v(0.082 * s, 0.255, 0.308)], 0.005, thread)
    trim.box(leather, 0.047, 0.03, 0.019, v(s * 0.121, 0.324, 0.263))
    trim.box(strap, 0.041, 0.021, 0.019, v(s * 0.121, 0.325, 0.272))
    trim.box(thread, 0.014, 0.034, 0.012, v(s * 0.127, 0.253, 0.265))
    cord(
      [
        v(s * 0.091, 0.363, 0.282),
        v(s * 0.144, 0.416, 0.18),
        v(s * 0.172, 0.457, 0.013),
        v(s * 0.144, 0.327, -0.117),
      ],
      0.024,
      strap,
    )
    cord([v(s * 0.145, 0.074, 0.172), v(s * 0.208, 0.059, 0.059), v(s * 0.202, 0.052, -0.064)], 0.02, strap)
  }
  trim.box(0xeb792d, 0.064, 0.036, 0.02, v(0, 0.08, 0.301))
  mount(rider.torso)
  for (let s of [-1, 1]) {
    cord([v(0.054 * s, 0.124, -0.022), v(0.056 * s, 0.116, 0.079), v(0.051 * s, 0.082, 0.137)], 0.009, strap)
    cord([v(0.138 * s, 0.026, 0.002), v(0.111 * s, 0.03, 0.116), v(0, 0.031, 0.168)], 0.005, 0xac522a)
  }
  mount(rider.head)
  let plait = [
    v(0.026, 0.557, 0.08),
    v(0.113, 0.54, 0.163),
    v(0.179, 0.476, 0.226),
    v(0.163, 0.362, 0.279),
    v(0.19, 0.265, 0.271),
    v(0.206, 0.218, 0.232),
  ]
  let curve = new T.CatmullRomCurve3(plait)
  for (let i = 0; i < 24; i++) {
    let f = i / 24,
      r = 0.033 * (1 - 0.54 * f)
    let knot = new T.SphereGeometry(1, 8, 6).scale(r, r * 0.85, r * 0.75).rotateZ((i % 2 ? 1 : -1) * 0.63)
    let p = curve.getPoint(f)
    p.x += i % 2 ? 0.009 : -0.009
    trim.add(knot, i === 20 ? 0xf59634 : [0x462219, 0x6c331b, 0x8e4627][i % 3]!, p)
  }
  mount(rider.torso)
  alpenglow(rider.root)
}
