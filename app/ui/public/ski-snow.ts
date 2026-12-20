import * as T from './terrain-three.ts'
import { DEPTH, EXTENT, RELIEF, WIDTH } from './terrain-data.ts'
import { createSky, terrainGeometry } from './mountain-scene.ts'
import type { Grid, Course, Rider } from './ski-course.ts'

export function randomSequence() {
  let seed = 4463
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647
}

function noiseMap() {
  let canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  let ctx = canvas.getContext('2d')!,
    tile = ctx.createImageData(256, 256)
  let rand = randomSequence()
  for (let i = 0; i < tile.data.length; i += 4) {
    tile.data[i] = rand() * 255
    tile.data[i + 1] = rand() * 255
    tile.data[i + 2] = rand() * 255
    tile.data[i + 3] = 255
  }
  ctx.putImageData(tile, 0, 0)
  let texture = new T.CanvasTexture(canvas)
  texture.wrapS = texture.wrapT = T.RepeatWrapping
  return texture
}

// A distant pass with the real valley DEM and the map's already resident
// satellite image. A separate depth range keeps ski edges sharp at 1 m.
export function mountains(grid: Grid, valley: T.Texture) {
  let scene = new T.Scene()
  let geometry = terrainGeometry(grid.region, grid.regionCells, false)
  geometry.scale(1000 * EXTENT, 1000 / RELIEF, 1000 * EXTENT)
  geometry.computeVertexNormals()
  let hills = new T.Mesh(
    geometry,
    new T.ShaderMaterial({
      uniforms: { valley: { value: valley } },
      vertexShader: `
      varying vec3 p, n;
      void main(){
        p = position;
        // Lower the coarse valley mesh under the detailed piste around the
        // player. This avoids exposing a cut edge on the steepest pitches.
        float nearField = 1.-smoothstep(280.,1100.,length(p.xz-cameraPosition.xz));
        p.y=mix(p.y,min(p.y,cameraPosition.y-170.),nearField);
        n = normal;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p,1.);
      }
    `,
      fragmentShader: `
      uniform sampler2D valley;
      varying vec3 p, n;
      void main(){
        vec2 uv = p.xz / vec2(${WIDTH * EXTENT * 1000},${DEPTH * EXTENT * 1000}) + .5;
        float d = length(p-cameraPosition);
        vec3 col = texture2D(valley,uv).rgb;
        float crag = texture2D(valley,fract(uv*8.71)).g-.5;
        float light = dot(normalize(n),normalize(vec3(-.8,.53,.6))) + crag*.18;
        vec3 snow = mix(vec3(.38,.51,.68),vec3(1.1,1.05,.97), smoothstep(.03,.85,light));
        col = mix(col*vec3(.57,.76,.94),snow, .7*smoothstep(.23,.88,col.g));
        col += crag*.103;
        col=mix(col,vec3(.76,.83,.91) + .08*light,1.-smoothstep(200.,945.,d));
        float mist = 1.-exp(-d*(.000041 + .00013*exp(-p.y*.0016)));
        col = mix(col, mix(vec3(.47,.62,.78),vec3(.92,.93,.95),mist), mist);
        gl_FragColor=vec4(mix(col,vec3(.92,.94,.98),smoothstep(.37,.50,max(abs(uv.x-.5),abs(uv.y-.5)))),1.);
      }
    `,
    }),
  )
  scene.add(hills, createSky())
  return scene
}

export const border = 78
export const margin = 36

// A ribbon along the surveyed run, with closer tessellation under the skis.
export function snowfield(
  course: Course,
  shade: T.Texture,
  shadow: T.Texture,
  lightView: T.Matrix4,
  ice?: T.Texture,
) {
  let width = course.route.width
  let cols = [-border, -56, -44, -38]
  for (let x = -width - 4; x <= width + 4; x += 2) cols.push(x)
  cols.push(38, 44, 56, border)
  let rows = Math.ceil((course.length + margin * 2) / 2)
  let geometry = new T.BufferGeometry()
  let positions = new Float32Array((rows + 1) * cols.length * 3)
  let uv = new Float32Array((rows + 1) * cols.length * 2)
  let indices = []
  let v = new T.Vector3()
  for (let row = 0; row <= rows; row++) {
    let s = ((course.length + margin * 2) * row) / rows - margin
    for (let [i, x] of cols.entries()) {
      let k = row * cols.length + i
      course.point(s, x, v).toArray(positions, k * 3)
      uv[k * 2] = x
      uv[k * 2 + 1] = s
      if (i && row) {
        let prev = k - cols.length
        indices.push(prev - 1, prev, k, k, k - 1, prev - 1)
      }
    }
  }
  geometry.setAttribute('position', new T.BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new T.BufferAttribute(uv, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  let { field, noise, cuts } = snowSurface(geometry, shade, shadow, lightView, course.length, ice)
  // Save the last eight metres of paired tracks in half-metre intervals.
  // The snow shader reads them in trail space, leaving gaps over jumps.
  let previousS = 0,
    previousX = 0
  function carve(p: Rider) {
    let start = Math.floor(previousS * 2)
    let end = Math.floor(p.s * 2)
    for (let i = start + 1; i <= end; i++) {
      cuts.copyWithin(1, 0, 16)
      cuts[0] = p.air > 0 ? 100 : T.MathUtils.lerp(previousX, p.x, (i / 2 - previousS) / (p.s - previousS))
    }
    previousS = p.s
    previousX = p.x
    field.material.uniforms.cutStart!.value = end
  }
  return { field, noise, carve }
}

// Project onto the same fragments as the ground and kickers. The inner
// ring closes on the predicted contact point as the flight runs out.
export const landingShader = `
  uniform vec3 landing;
  vec3 landingZone(vec3 snow, vec2 world) {
    if(landing.z<=0.) return snow;
    vec2 q=world-landing.xy;
    float r=length(q);
    float aa=clamp(fwidth(r)*.6,.015,.18);
    if(r>2.9) return snow;
    float rim=abs(r-2.15);
    float timer=abs(r-1.72*landing.z);
    vec3 blue=vec3(.015,.26,.69), navy=vec3(.015,.11,.29);
    vec3 col=mix(snow,blue,.25*(1.-smoothstep(2.,2.42,r)));
    col=mix(col,navy,1.-smoothstep(.17-aa,.17+aa,rim));
    col=mix(col,vec3(.06,1.,1.),1.-smoothstep(.092-aa,.092+aa,rim));
    col=mix(col,blue,1.-smoothstep(.075-aa,.075+aa,timer));
    col=mix(col,navy,1.-smoothstep(.41-aa,.41+aa,r));
    col=mix(col,vec3(1.,.8,.13),1.-smoothstep(.26-aa,.26+aa,r));
    return col;
  }
`

export function snowSurface(
  geometry: T.BufferGeometry,
  shade: T.Texture,
  shadow: T.Texture,
  lightView: T.Matrix4,
  length = 0,
  ice?: T.Texture,
) {
  let noise = noiseMap()
  let cuts = new Float32Array(17).fill(100)
  let patch = new T.Vector3(),
    track = new T.Vector3()
  let field = new T.Mesh(
    geometry,
    new T.ShaderMaterial({
      transparent: !length,
      uniforms: {
        shadeBounds: { value: patch },
        track: { value: track },
        cuts: { value: cuts },
        cutStart: { value: 0 },
        landing: { value: new T.Vector3() },
        deep: { value: 0 },
        noiseTile: { value: noise },
        shade: { value: shade },
        shadow: { value: shadow },
        lightView: { value: lightView },
        powder: { value: ice },
      },
      vertexShader: `
      varying vec3 p,n;
      varying vec2 trail, light;
      uniform mat4 lightView;
      void main(){
        p=position;
        n=normal;
        trail=uv;
        light=(lightView*vec4(position,1.)).xy*.5+.5;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }
    `,
      fragmentShader: `
      varying vec3 p,n;
      varying vec2 trail, light;
      uniform sampler2D noiseTile, shade, shadow, powder;
      uniform float cuts[17], cutStart;
      uniform vec3 shadeBounds, track;
      uniform float deep;
      ${landingShader}
      void main(){
        vec2 uv = ${length ? `vec2(.5+trail.x/${border * 2}.0, (trail.y+${margin}.0)/${length + 2 * margin}.0)` : '(p.xz-shadeBounds.xy)/shadeBounds.z+.5'};

        float d=length(cameraPosition-p);
        float forest=texture2D(shade,uv).a;
        ${length ? '' : 'forest*=1.-smoothstep(.38,.49,max(abs(uv.x-.5),abs(uv.y-.5)));'}
        float rider=texture2D(shadow,light).a;
        float penumbra=1.-(1.-forest)*(1.-rider*.92);
        // Metre-scale wind pillows, rippled crust and grains. Shading the
        // height differences keeps the highlights anchored as the camera pans.
        vec2 t=mat2(.84,-.54,.54,.84)*trail;
        vec2 windUV=t*vec2(.0032,.00165);
        vec3 drift=texture2D(noiseTile,windUV).rgb;
        vec3 ripple=texture2D(noiseTile,t*vec2(.018,.009)+drift.xy*.006).rgb;
        vec3 granules=texture2D(noiseTile,t*.102).rgb;
        float bank=texture2D(noiseTile,windUV+vec2(.0019,.0008)).r-drift.r;
        float ridge=texture2D(noiseTile,t*vec2(.018,.009)+drift.xy*.006+vec2(.0017,.0006)).g-ripple.g;
        float closeup=1.-smoothstep(5.,62.,d);
        float variation=(bank*.18+ridge*.082)*(.24+.76*closeup)*(1.+.25*deep)+(granules.r-.5)*.067;
        float sun=dot(normalize(n),normalize(vec3(.65,.67,-.3)));
        float lit=smoothstep(-.29,1.05,sun+variation+.13*(drift.b-.5));
        vec3 snow=mix(vec3(.53,.665,.845),vec3(1.,.987,.958),lit);
        snow+=variation*vec3(.74,.63,.47)+.16*smoothstep(.86,.98,granules.b);
        ${
          ice
            ? `
        // Blue pockets of shade and gold light on wind-packed ripples.
        float grit=texture2D(powder,trail*.094+ripple.xy*.012).g-.82;
        float wind=texture2D(powder,trail*vec2(.27,.145)).r-.75;
        float warmth=smoothstep(.44,.72,drift.r + .2*variation + .23*grit);
        vec3 lightSnow=mix(vec3(.63,.728,.877),vec3(1.,.882,.757),.28+.72*warmth);
        snow=lightSnow+grit*.71+wind*.42+variation*.84;
        snow += vec3(1.,.76,.51)*smoothstep(.88,.99,granules.b)*.24;
        `
            : ''
        }
        // Previous skiers' parallel grooves meander independently of the gates.
        ${
          length
            ? `for(int i=0;i<3;i++){
          float j=float(i);
          float lane = trail.x + (j-1.)*8. + sin(trail.y*(.063+j*.021)+j*12.)*(6.+j*2.);
          float rut=abs(abs(lane)-.18);
          snow += (.056*(1.-smoothstep(.035,.098,rut))-.122*(1.-smoothstep(.018,.057,rut)))*(1.-smoothstep(10.,41.,d));
        }
        vec2 local=trail;`
            : `
        vec2 delta=p.xz-track.xy;
        vec2 local=vec2(dot(delta,vec2(cos(track.z),sin(track.z))),dot(delta,vec2(sin(track.z),-cos(track.z))));`
        }
        float along = cutStart-2.*local.y;
        if (along>=0. && along<16.) {
          int k=int(along);
          if(cuts[k]<90. && cuts[k+1]<90.) {
            float x=mix(cuts[k],cuts[k+1],fract(along));
            float groove=abs(abs(local.x-x)-.184);
            float lip=.076+deep*.038+.04*(ripple.r-.5);
            float trench=1.-smoothstep(.02,lip,groove);
            float rim=1.-smoothstep(.0,.095,abs(groove-lip));
            vec3 cut=vec3(.1,.095,.08)*rim-vec3(.19,.136,.081)*trench;
            cut-=vec3(.05,.037,.021)*deep*(1.-smoothstep(.18,.47,abs(local.x-x)));
            snow+=cut*(1.-smoothstep(10.,16.,along));
          }
        }
        ${ice ? 'snow=mix(snow,snow*vec3(.47,.634,.94),penumbra);' : 'snow*=1.-penumbra*vec3(.42,.31,.185);'}
        gl_FragColor=vec4(landingZone(mix(snow,vec3(.66,.765,.88),smoothstep(28.,560.,d)),p.xz),
          ${length ? '1.' : '1.-smoothstep(195.,680.,d)'});
      }
    `,
    }),
  )
  field.renderOrder = -1
  return { field, noise, cuts, patch, track }
}

// Wrap a cloud of flakes around the chase camera. Their positions stay
// anchored in the world as the skier turns and moves through a gust.
export function snowfall(lite: boolean) {
  let count = lite ? 1600 : 3400
  let clock = { value: 0 }
  let mesh = new T.InstancedMesh(
    new T.PlaneGeometry(1, 1),
    new T.ShaderMaterial({
      uniforms: { clock },
      transparent: true,
      depthWrite: false,
      vertexShader: `
      varying vec2 v;
      varying float opacity;
      uniform float clock;
      void main(){
        vec3 seed=instanceMatrix[3].xyz;
        float k=instanceMatrix[0][0];
        vec3 drift=vec3(clock*1.5+1.8*sin(clock*1.3+seed.x*.09),-clock*(1.2+k),.45*clock);
        vec3 p=mod(seed+drift-cameraPosition+14.,28.)-14.;
        vec4 eye=viewMatrix*vec4(cameraPosition+p,1.);
        eye.xy+=position.xy*vec2(.039,.061)*(1.+k);
        opacity=smoothstep(.7,3.,-eye.z)*(1.-smoothstep(8.,14.,length(p)));
        v=uv-.5;
        gl_Position=projectionMatrix*eye;
      }`,
      fragmentShader: `
      varying vec2 v;
      varying float opacity;
      void main(){gl_FragColor=vec4(.96,.99,1.,opacity*(1.-smoothstep(.1,.5,length(v))));}`,
    }),
    count,
  )
  let random = randomSequence(),
    m = new T.Matrix4()
  for (let i = 0; i < count; i++) {
    mesh.setMatrixAt(i, m.makeScale(random(), 1, 1).setPosition(random() * 28, random() * 28, random() * 28))
  }
  mesh.frustumCulled = false
  return { mesh, clock }
}
