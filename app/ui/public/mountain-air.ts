import { RELIEF, SUN } from './terrain-data.ts'

// One atmosphere for the snow, forest, cloud and sky. Colours are linear until
// develop(), which matches the exposure curve of scripts/terrain/bake.py.
export const atmosphere = `
  const vec3 SUN = vec3(${SUN.map(v => v.toFixed(4)).join(',')});
  const vec3 SUNLIGHT = vec3(1.46,1.27,1.007);
  const vec3 SKYLIGHT = vec3(.18,.285,.48);
  vec3 develop(vec3 x) {
    x *= 1.06;
    x = mix(x, .4 + .6*(1.-exp(-(x-.4)/.6)), step(.4, x));
    x = mix(vec3(dot(x, vec3(.2126,.7152,.0722))), x, 1.2);
    return mix(x*12.92, 1.055*pow(max(x,vec3(.0001)), vec3(1./2.4))-.055, step(.0031308, x));
  }
  vec3 airLight(vec3 dir) {
    float sun = max(0., dot(normalize(vec3(dir.x,0.,dir.z)), normalize(vec3(SUN.x,0.,SUN.z))));
    vec3 horizon = mix(vec3(.72,.83,.92), vec3(.96,.92,.84), sun*sun);
    vec3 zenith = mix(vec3(.16,.37,.66), vec3(.30,.50,.74), sun);
    return mix(horizon, zenith, pow(smoothstep(-.03, .62, dir.y), .72));
  }
  // Clear, cold air. Blue scatter builds with distance and pools in valleys.
  vec3 throughAir(vec3 c, vec3 point, float focus) {
    vec3 ray = point - cameraPosition;
    float d = length(ray);
    float haze = 1.-exp(-d*.012 - max(d-focus-1.2,0.)*(.020+.034*exp(-max(point.y,0.)*1.5)));
    vec3 blue = mix(vec3(.30,.47,.70), airLight(ray/d), smoothstep(.2,.95,haze));
    return mix(c, blue, haze);
  }
  // Metres above sea level at a point in the scene.
  float altitude(float y) { return y*${(1000 / RELIEF).toFixed(2)} + 440.; }
`

export const noiseShader = `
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
  float billow(vec2 p) {
    float sum = 0., weight = .5;
    for (int i=0; i<5; i++) {
      sum += weight*noise(p);
      p = mat2(1.7,1.05,-1.05,1.7)*p + 7.3;
      weight *= .5;
    }
    return sum;
  }
`
