import * as THREE from 'three'
import { clientEntry, css, on, ref } from 'remix/component'
import type { Handle } from 'remix/component'

import {
  decodeElevationGrid,
  RESORT_LIFTS,
  SKI_RUNS,
  TERRAIN_BBOX,
  TERRAIN_COLS,
  TERRAIN_MAX_M,
  TERRAIN_MIN_M,
  TERRAIN_ROWS,
  ZONE_COORDS,
} from './mackenzie-terrain.ts'
import { ChevronRight } from './icons.tsx'

export interface ZoneItem {
  name: string
  state: 'open' | 'closed' | 'scheduled' | 'hold' | 'unknown'
  label: string
}

const LAYERS = [
  ['none', 'None'],
  ['zones', 'Zones'],
  ['status', 'Run status'],
  ['groomed', 'Groomed'],
  ['slope', 'Slope 30°+'],
] as const
type TrailLayer = (typeof LAYERS)[number][0]

function usesRunReport(layer: TrailLayer) {
  return layer === 'status' || layer === 'groomed'
}

const statusColors = {
  Open: 'var(--up)',
  Closed: 'var(--down)',
  Groomed: 'var(--route)',
  Marginal: 'var(--warn)',
  'Not reported': 'var(--ink-3)',
}
export type RunStatus = keyof typeof statusColors

export interface GroomingLayerData {
  runs: { status: RunStatus; groomed: boolean }[]
  source: string
  groomedCount: number
  totalCount: number
}

export interface ZoneMap3DProps {
  zones: ZoneItem[]
  grooming: GroomingLayerData | null
  summary: string
  reportUrl: string
}

const MIN_ZOOM_DIST = 2.8
const MAX_ZOOM_DIST = 12.2

// Physical scale of expanded TERRAIN_BBOX at ~50.97°N (in world units, 1 unit ≈ 1 km).
const WORLD_W = 7.98 // east-west km
const WORLD_D = 7.78 // north-south km
const ELEV_SCALE = 0.00145 // 1000m = 1.45 world units (sculpted alpine vertical relief)
const PLINTH_BASE_Y = -0.18 // uniform slab floor below 441m valley floor

const CLEAN_LANDMARKS: Array<{ name: string; lat: number; lon: number; ele: number }> = [
  { name: 'Mt. Mackenzie', lat: 50.96385, lon: -118.08939, ele: 2456 },
  { name: 'Village', lat: 50.95832, lon: -118.16318, ele: 512 },
]

function latLonToXZ(lat: number, lon: number): [number, number] {
  let u = (lon - TERRAIN_BBOX.west) / (TERRAIN_BBOX.east - TERRAIN_BBOX.west)
  let v = (TERRAIN_BBOX.north - lat) / (TERRAIN_BBOX.north - TERRAIN_BBOX.south)
  return [(u - 0.5) * WORLD_W, (v - 0.5) * WORLD_D]
}

function sampleHeightM(grid: Uint16Array, lat: number, lon: number): number {
  let u = Math.min(1, Math.max(0, (lon - TERRAIN_BBOX.west) / (TERRAIN_BBOX.east - TERRAIN_BBOX.west)))
  let v = Math.min(1, Math.max(0, (TERRAIN_BBOX.north - lat) / (TERRAIN_BBOX.north - TERRAIN_BBOX.south)))
  let fx = u * (TERRAIN_COLS - 1)
  let fy = v * (TERRAIN_ROWS - 1)
  let x0 = Math.floor(fx)
  let y0 = Math.floor(fy)
  let x1 = Math.min(TERRAIN_COLS - 1, x0 + 1)
  let y1 = Math.min(TERRAIN_ROWS - 1, y0 + 1)
  let tx = fx - x0
  let ty = fy - y0
  let h00 = grid[y0 * TERRAIN_COLS + x0] ?? TERRAIN_MIN_M
  let h10 = grid[y0 * TERRAIN_COLS + x1] ?? TERRAIN_MIN_M
  let h01 = grid[y1 * TERRAIN_COLS + x0] ?? TERRAIN_MIN_M
  let h11 = grid[y1 * TERRAIN_COLS + x1] ?? TERRAIN_MIN_M
  let h0 = h00 * (1 - tx) + h10 * tx
  let h1 = h01 * (1 - tx) + h11 * tx
  return h0 * (1 - ty) + h1 * ty
}

function eleToY(eleM: number): number {
  return (eleM - TERRAIN_MIN_M) * ELEV_SCALE
}

const style = css({
  position: 'relative',
  overflow: 'hidden',
  height: '440px',
  display: 'flex',
  flexDirection: 'column',
  userSelect: 'none',
  '& .stage': {
    position: 'relative',
    flex: '1 1 auto',
    minHeight: 0,
    background:
      'light-dark(linear-gradient(180deg, #b8d3eb 0%, #dceaf6 52%, #edf3f8 100%), linear-gradient(180deg, #162436 0%, #20344c 52%, #182330 100%))',
  },
  '& canvas': {
    position: 'absolute',
    inset: 0,
    width: '100%',
    height: '100%',
    display: 'block',
    cursor: 'grab',
    touchAction: 'none',
  },
  '& canvas:active': { cursor: 'grabbing' },
  '& svg.leaders': {
    position: 'absolute',
    inset: 0,
    width: '100%',
    height: '100%',
    pointerEvents: 'none',
    zIndex: 2,
  },
  '& .pins': {
    position: 'absolute',
    inset: 0,
    pointerEvents: 'none',
    zIndex: 3,
    overflow: 'hidden',
  },
  '& .pin': {
    position: 'absolute',
    left: 0,
    top: 0,
    display: 'inline-flex',
    alignItems: 'center',
    gap: '6px',
    whiteSpace: 'nowrap',
    padding: '3px 7px 3px 6px',
    background: 'light-dark(rgb(250 248 243 / 0.86), rgb(15 20 28 / 0.82))',
    backdropFilter: 'blur(4px)',
    border: '1px solid light-dark(rgb(23 22 20 / 0.16), rgb(235 231 223 / 0.16))',
    borderRadius: 'var(--radius-s)',
    willChange: 'transform',
  },
  '& .pin.sky': {
    padding: '4px 9px 4px 7px',
    background: 'var(--panel)',
    border: '1px solid var(--rule-strong)',
    borderRadius: 'var(--radius-s)',
    boxShadow: '0 4px 16px rgb(0 0 0 / 0.28)',
  },
  '& .pin i': {
    position: 'relative',
    width: '11px',
    height: '11px',
    borderRadius: '50%',
    border: '1.75px solid var(--tone)',
    background: 'var(--panel)',
    boxShadow: '0 0 0 2px var(--panel)',
    flexShrink: 0,
  },
  '& .pin.open i': { background: 'var(--tone)' },
  '& .pin.open i::after': {
    content: '""',
    position: 'absolute',
    inset: '2.5px',
    borderRadius: '50%',
    background: 'var(--panel)',
  },
  '& .pin.closed i::before, & .pin.closed i::after': {
    content: '""',
    position: 'absolute',
    left: '1.5px',
    right: '1.5px',
    top: '50%',
    height: '1.5px',
    background: 'var(--tone)',
    transform: 'rotate(45deg)',
  },
  '& .pin.closed i::after': { transform: 'rotate(-45deg)' },
  '& .pin.scheduled i, & .pin.hold i': {
    background: 'linear-gradient(90deg, var(--tone) 50%, var(--panel) 50%)',
  },
  '& .pin.open': { '--tone': 'var(--up)' },
  '& .pin.closed': { '--tone': 'var(--down)' },
  '& .pin.scheduled, & .pin.hold, & .pin.unknown': { '--tone': 'var(--warn)' },
  '& .pin .lbl': { display: 'flex', flexDirection: 'column', lineHeight: 1.15 },
  '& .pin b': {
    fontFamily: 'var(--font-mono)',
    fontWeight: 600,
    fontSize: '10.5px',
    letterSpacing: '0.05em',
    textTransform: 'uppercase',
    color: 'var(--ink)',
    textShadow: '0 0 8px var(--panel), 0 0 3px var(--panel)',
  },
  '& .pin.closed b': { color: 'var(--ink)' },
  '& .pin small': {
    fontFamily: 'var(--font-mono)',
    fontSize: '9.5px',
    color: 'var(--tone)',
    fontWeight: 500,
    textShadow: '0 0 6px var(--panel)',
  },
  '& .pin.sky b, & .pin.sky small': { textShadow: 'none' },
  '& .pin.sky .behind': {
    fontFamily: 'var(--font-mono)',
    fontSize: '8.5px',
    letterSpacing: '0.06em',
    textTransform: 'uppercase',
    color: 'var(--ink-3)',
    marginLeft: '6px',
  },
  '& .landmark': {
    position: 'absolute',
    left: 0,
    top: 0,
    fontFamily: 'var(--font-mono)',
    fontSize: '9.5px',
    letterSpacing: '0.07em',
    textTransform: 'uppercase',
    color: 'var(--ink-2)',
    whiteSpace: 'nowrap',
    textShadow: '0 0 8px var(--panel), 0 0 3px var(--panel)',
    pointerEvents: 'none',
  },
  '& .hud-left': {
    position: 'absolute',
    left: '12px',
    top: '10px',
    zIndex: 4,
    pointerEvents: 'none',
    fontFamily: 'var(--font-mono)',
    fontSize: '10px',
    letterSpacing: '0.07em',
    textTransform: 'uppercase',
    color: 'var(--ink-2)',
    background: 'light-dark(rgb(250 248 243 / 0.8), rgb(15 20 28 / 0.72))',
    backdropFilter: 'blur(4px)',
    border: '1px solid var(--rule)',
    borderRadius: 'var(--radius-s)',
    padding: '6px 9px',
    lineHeight: 1.55,
  },
  '& .hud-left b': { color: 'var(--ink)', fontWeight: 600, marginRight: '6px' },
  '& .hud-controls': {
    position: 'absolute',
    right: '12px',
    top: '10px',
    zIndex: 6,
    display: 'inline-flex',
    alignItems: 'center',
    gap: '2px',
    background: 'var(--panel)',
    border: '1px solid var(--rule)',
    borderRadius: 'var(--radius-s)',
    padding: '2px',
  },
  '& .hud-controls label': {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '5px',
    borderRadius: 'var(--radius-s)',
    padding: '7px 9px',
    fontFamily: 'var(--font-mono)',
    fontSize: '10px',
    letterSpacing: '0.06em',
    textTransform: 'uppercase',
    whiteSpace: 'nowrap',
    color: 'var(--ink-2)',
    cursor: 'pointer',
  },
  '& .hud-controls input': {
    margin: 0,
    width: '12px',
    height: '12px',
    accentColor: 'var(--route)',
    cursor: 'inherit',
  },
  '& .hud-controls label:hover': { color: 'var(--ink)', background: 'var(--panel-2)' },
  '& .hud-controls label:has(:checked)': {
    background: 'var(--route-soft)',
    color: 'var(--route)',
    fontWeight: 600,
  },
  '& .hud-controls label:has(:disabled)': { color: 'var(--ink-3)', cursor: 'default' },
  '& .hud-zoom': {
    position: 'absolute',
    right: '12px',
    bottom: '10px',
    zIndex: 6,
    display: 'inline-flex',
    flexDirection: 'column',
    gap: '2px',
    background: 'var(--panel)',
    border: '1px solid var(--rule)',
    borderRadius: 'var(--radius-s)',
    padding: '2px',
  },
  '& .hud-zoom button': {
    appearance: 'none',
    background: 'transparent',
    border: 0,
    borderRadius: 'var(--radius-s)',
    width: '26px',
    height: '24px',
    display: 'grid',
    placeItems: 'center',
    fontFamily: 'var(--font-mono)',
    fontSize: '14px',
    fontWeight: 600,
    lineHeight: 1,
    color: 'var(--ink-2)',
    cursor: 'pointer',
    transition: 'background-color 140ms var(--ease-out), color 140ms var(--ease-out)',
  },
  '& .hud-zoom button:hover': { color: 'var(--ink)', background: 'var(--panel-2)' },
  '& .hud-zoom .fs-btn': {
    borderBottom: '1px solid var(--rule-2)',
    marginBottom: '2px',
    paddingBottom: '2px',
    height: '26px',
  },
  '&.fullscreen': {
    position: 'fixed',
    inset: 0,
    zIndex: 900,
    height: '100dvh',
    width: '100vw',
    borderRadius: 0,
    border: 0,
  },
  '& .legend .groom-key': { display: 'inline-flex', alignItems: 'center', gap: '6px' },
  '& .legend .groom-key em': {
    display: 'inline-block',
    width: '14px',
    height: '4px',
    borderRadius: '2px',
    background: '#f4c44e',
  },
  '& .run-picker': {
    position: 'absolute',
    bottom: '10px',
    left: '12px',
    zIndex: 5,
    maxWidth: 'calc(100% - 72px)',
    padding: '6px 8px',
    fontFamily: 'var(--font-mono)',
    fontSize: '11px',
    color: 'var(--ink)',
    background: 'var(--panel)',
    border: '1px solid var(--rule)',
    borderRadius: 'var(--radius-s)',
    cursor: 'pointer',
  },
  '& .status-key': { display: 'inline-flex', alignItems: 'center', gap: '6px' },
  '& .status-key em': { width: '21px', borderTop: '3px solid' },
  '& .status-key em[data-status="Closed"]': { borderTopStyle: 'dashed' },
  '& .status-key em[data-status="Not reported"]': { borderTopStyle: 'dotted' },
  '& .drag-hint': {
    position: 'absolute',
    left: '14px',
    bottom: '10px',
    zIndex: 4,
    pointerEvents: 'none',
    fontFamily: 'var(--font-mono)',
    fontSize: '9.5px',
    letterSpacing: '0.06em',
    textTransform: 'uppercase',
    color: 'var(--ink-3)',
  },
  '& .legend': {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: '8px 16px',
    padding: '9px 14px',
    fontFamily: 'var(--font-mono)',
    fontSize: '11px',
    color: 'var(--ink-2)',
    borderTop: '1px solid var(--rule)',
    background: 'var(--panel)',
    zIndex: 5,
  },
  '& .legend i': {
    display: 'inline-block',
    width: '9px',
    height: '9px',
    borderRadius: '50%',
    border: '1.75px solid var(--tone)',
    verticalAlign: '-1px',
    marginRight: '6px',
    boxSizing: 'border-box',
  },
  '& .legend .open i': { background: 'var(--up)', '--tone': 'var(--up)' },
  '& .legend .closed i': { '--tone': 'var(--down)' },
  '& .legend .lift-key': { display: 'inline-flex', alignItems: 'center', gap: '6px' },
  '& .legend .lift-key em': {
    display: 'inline-block',
    width: '16px',
    height: '4px',
    borderRadius: '2px',
    background: '#ef4426',
  },
  '& .legend .tree-key': { display: 'inline-flex', alignItems: 'center', gap: '6px' },
  '& .legend .tree-key em': {
    display: 'inline-block',
    width: '10px',
    height: '10px',
    borderRadius: '2px',
    background: '#355c4c',
    border: '1px solid var(--rule)',
  },
  '& .legend .run-key': { display: 'inline-flex', alignItems: 'center', gap: '6px' },
  '& .legend .run-key em': {
    display: 'inline-block',
    width: '10px',
    height: '10px',
    borderRadius: '2px',
    background: '#edf3fa',
    border: '1px solid var(--rule)',
  },
  '& .legend .sky-key': { display: 'inline-flex', alignItems: 'center', gap: '6px' },
  '& .legend .sky-key em': {
    display: 'inline-block',
    width: '14px',
    height: '0',
    borderTop: '1.5px dashed var(--ink-2)',
  },
  '& .legend .more': {
    marginLeft: 'auto',
    display: 'inline-flex',
    alignItems: 'center',
    gap: '2px',
    color: 'var(--route)',
    fontWeight: 500,
    textDecoration: 'none',
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
  },
  '& .legend .more:hover': { textDecoration: 'underline' },
  '@media (max-width: 900px)': {
    '& .hud-left': { display: 'none' },
  },
  '@media (max-width: 720px)': {
    height: '420px',
    '& .drag-hint': { display: 'none' },
    '& .hud-controls': {
      left: '8px',
      right: '8px',
      top: '8px',
      flexWrap: 'wrap',
      justifyContent: 'center',
      gap: '2px',
    },
    '& .hud-controls label': {
      padding: '7px 4px',
      gap: '3px',
      fontSize: '9.5px',
      letterSpacing: 0,
    },
    '& .pin': {
      padding: '2px 5px 2px 5px',
      gap: '5px',
    },
    '& .pin b': { fontSize: '9.5px' },
    '& .pin small': { fontSize: '8.5px' },
    '& .legend': { gap: '6px 10px', padding: '8px 10px', fontSize: '10px' },
  },
})

interface ProjectedPin {
  zone: ZoneItem
  x: number
  y: number
  anchorX: number
  anchorY: number
  occluded: boolean
  visible: boolean
}

interface ProjectedLandmark {
  name: string
  ele: number
  x: number
  y: number
  visible: boolean
}

function buildTerrainGeometry(grid: Uint16Array): THREE.BufferGeometry {
  let geo = new THREE.PlaneGeometry(WORLD_W, WORLD_D, TERRAIN_COLS - 1, TERRAIN_ROWS - 1)
  geo.rotateX(-Math.PI / 2)

  let pos = geo.attributes.position as THREE.BufferAttribute
  let elevAttr = new Float32Array(pos.count)
  for (let i = 0; i < pos.count; i++) {
    let eleM = grid[i] ?? TERRAIN_MIN_M
    pos.setY(i, eleToY(eleM))
    elevAttr[i] = eleM
  }
  geo.setAttribute('aElevation', new THREE.BufferAttribute(elevAttr, 1))
  geo.computeVertexNormals()
  return geo
}

// Builds clean vertical cutaway side walls around all 4 edges of the DEM down to PLINTH_BASE_Y,
// giving the real unmodified terrain a solid 360° topographic-block plinth.
function buildPlinthSkirtGeometry(grid: Uint16Array): THREE.BufferGeometry {
  let verts: number[] = []
  let normals: number[] = []

  let coordAt = (r: number, c: number): [number, number, number] => {
    let u = c / (TERRAIN_COLS - 1)
    let v = r / (TERRAIN_ROWS - 1)
    let x = (u - 0.5) * WORLD_W
    let z = (v - 0.5) * WORLD_D
    let y = eleToY(grid[r * TERRAIN_COLS + c] ?? TERRAIN_MIN_M)
    return [x, y, z]
  }

  let pushQuad = (a: [number, number, number], b: [number, number, number], nx: number, nz: number) => {
    let aBot: [number, number, number] = [a[0], PLINTH_BASE_Y, a[2]]
    let bBot: [number, number, number] = [b[0], PLINTH_BASE_Y, b[2]]
    verts.push(...a, ...aBot, ...b, ...b, ...aBot, ...bBot)
    for (let k = 0; k < 6; k++) normals.push(nx, 0, nz)
  }

  // North edge (r = 0, facing -Z)
  for (let c = 0; c < TERRAIN_COLS - 1; c++) {
    pushQuad(coordAt(0, c + 1), coordAt(0, c), 0, -1)
  }
  // South edge (r = ROWS - 1, facing +Z)
  for (let c = 0; c < TERRAIN_COLS - 1; c++) {
    pushQuad(coordAt(TERRAIN_ROWS - 1, c), coordAt(TERRAIN_ROWS - 1, c + 1), 0, 1)
  }
  // West edge (c = 0, facing -X)
  for (let r = 0; r < TERRAIN_ROWS - 1; r++) {
    pushQuad(coordAt(r, 0), coordAt(r + 1, 0), -1, 0)
  }
  // East edge (c = COLS - 1, facing +X)
  for (let r = 0; r < TERRAIN_ROWS - 1; r++) {
    pushQuad(coordAt(r + 1, TERRAIN_COLS - 1), coordAt(r, TERRAIN_COLS - 1), 1, 0)
  }

  let geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3))
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  return geo
}

function createPlinthMaterial(isDark: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uTopCol: { value: new THREE.Color(isDark ? '#27303d' : '#a8a296') },
      uBotCol: { value: new THREE.Color(isDark ? '#141920' : '#7f7a70') },
      uLineCol: { value: new THREE.Color(isDark ? '#3a4658' : '#c6c0b4') },
      uKeyDir: { value: new THREE.Vector3(-0.72, 0.56, -0.4).normalize() },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      void main() {
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uTopCol;
      uniform vec3 uBotCol;
      uniform vec3 uLineCol;
      uniform vec3 uKeyDir;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      void main() {
        float t = clamp((vWorldPos.y + 0.18) / 2.6, 0.0, 1.0);
        vec3 base = mix(uBotCol, uTopCol, t);
        float shade = 0.72 + 0.28 * clamp(dot(normalize(vWorldNormal), uKeyDir) * 0.5 + 0.5, 0.0, 1.0);
        vec3 col = base * shade;
        // Subtle 250m elevation datum lines along the cutaway cross-section walls
        float band = vWorldPos.y / 0.3625;
        float dist = abs(fract(band - 0.5) - 0.5) / max(fwidth(band), 0.0001);
        float line = (1.0 - smoothstep(0.0, 1.1, dist)) * 0.35;
        col = mix(col, uLineCol, line);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  })
}

// Resolve light-dark() through CSS before handing the colours to Canvas.
function resolveColor(color: string) {
  let swatch = document.createElement('span')
  swatch.style.color = color
  document.body.append(swatch)
  let value = getComputedStyle(swatch).color
  swatch.remove()
  return value
}

const RUN_LABELS = SKI_RUNS.map((run) => {
  let area = run.area
  if (area === 'Stoke Base to Revelation Lodge') area = 'Mid'
  if (area === 'Revelation Lodge to Village Base') area = 'Lower'
  return area ? `${run.n} · ${area}` : run.n ?? ''
})
const RUN_CHOICES = [...new Map(RUN_LABELS.map((label, index) => [label, index]))]
  .filter(([label]) => label)
  .sort(([a], [b]) => a.localeCompare(b))

// Match the point on the visible terrain to a centreline within ~55 metres.
function nearestRun(x: number, z: number) {
  let best = 0.055 ** 2
  let index = -1
  for (let [i, run] of SKI_RUNS.entries()) {
    if (!run.n) continue
    for (let j = 1; j < run.p.length; j++) {
      let [ax, az] = latLonToXZ(...run.p[j - 1]!)
      let [bx, bz] = latLonToXZ(...run.p[j]!)
      let dx = bx - ax
      let dz = bz - az
      let t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)))
      let distance = (x - ax - dx * t) ** 2 + (z - az - dz * t) ** 2
      if (distance < best) {
        best = distance
        index = i
      }
    }
  }
  return index
}

function buildTrailMapTexture(
  grid: Uint16Array,
  isDark: boolean,
  layer: TrailLayer,
  grooming: GroomingLayerData | null,
  selected: string,
): THREE.CanvasTexture {
  let size = 1024
  let canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  let ctx = canvas.getContext('2d')!

  let toPX = (lat: number, lon: number): [number, number] => {
    let u = (lon - TERRAIN_BBOX.west) / (TERRAIN_BBOX.east - TERRAIN_BBOX.west)
    let v = (TERRAIN_BBOX.north - lat) / (TERRAIN_BBOX.north - TERRAIN_BBOX.south)
    return [u * size, v * size]
  }

  // 1. Base snowpack fill (above treeline & cleared corridors)
  let snowColor = isDark ? '#dde7f2' : '#f8fbff'
  ctx.fillStyle = snowColor
  ctx.fillRect(0, 0, size, size)

  // 2. Paint evergreen tree areas below the ~1820m treeline using the real DEM elevation
  let treeBase = isDark ? '#234237' : '#325b4b'
  let treeMid = isDark ? '#2d5345' : '#3f6e5b'
  let treeDark = isDark ? '#1a332a' : '#26473a'

  // Deterministic pseudo-random helper for organic tree canopy stippling
  let seed = 1337
  let rand = () => {
    seed = (seed * 16807) % 2147483647
    return (seed - 1) / 2147483646
  }

  // Paint continuous forest base where elevation < 1800m
  let cellW = size / (TERRAIN_COLS - 1)
  let cellH = size / (TERRAIN_ROWS - 1)
  for (let r = 0; r < TERRAIN_ROWS - 1; r++) {
    for (let c = 0; c < TERRAIN_COLS - 1; c++) {
      let ele = grid[r * TERRAIN_COLS + c] ?? TERRAIN_MIN_M
      if (ele < 1820) {
        let density = ele < 1620 ? 1 : (1820 - ele) / 200
        ctx.fillStyle = treeBase
        ctx.globalAlpha = Math.min(1, density * 0.96)
        ctx.fillRect(c * cellW - 1, r * cellH - 1, cellW + 2, cellH + 2)
      }
    }
  }
  ctx.globalAlpha = 1

  // Stipple evergreen tree clusters for crisp trail-map texture
  for (let i = 0; i < 4200; i++) {
    let px = rand() * size
    let py = rand() * size
    let lon = TERRAIN_BBOX.west + (px / size) * (TERRAIN_BBOX.east - TERRAIN_BBOX.west)
    let lat = TERRAIN_BBOX.north - (py / size) * (TERRAIN_BBOX.north - TERRAIN_BBOX.south)
    let ele = sampleHeightM(grid, lat, lon)
    if (ele > 1840) continue
    if (ele > 1680 && rand() > (1840 - ele) / 160) continue
    let rad = 2.2 + rand() * 3.8
    ctx.fillStyle = rand() > 0.45 ? treeMid : treeDark
    ctx.beginPath()
    ctx.arc(px, py, rad, 0, Math.PI * 2)
    ctx.fill()
  }

  // 3. Carve cleared snowy ski runs right through the evergreen trees!
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  // First pass: soft gladed tree runs (lighter thinned forest)
  for (let run of SKI_RUNS) {
    if (!run.g) continue
    ctx.beginPath()
    run.p.forEach(([lat, lon], idx) => {
      let [x, y] = toPX(lat, lon)
      if (idx === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    })
    ctx.strokeStyle = isDark ? 'rgba(185, 206, 218, 0.42)' : 'rgba(225, 238, 242, 0.55)'
    ctx.lineWidth = 15
    ctx.stroke()
  }

  // Second pass: cleared cut ski runs (crisp bright snowy corridors through the trees)
  for (let run of SKI_RUNS) {
    if (run.g) continue
    ctx.beginPath()
    run.p.forEach(([lat, lon], idx) => {
      let [x, y] = toPX(lat, lon)
      if (idx === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    })
    // Wide cleared snow swath
    ctx.strokeStyle = snowColor
    ctx.lineWidth = run.d === 'green' ? 14 : run.d === 'blue' ? 12 : 9.5
    ctx.stroke()
  }

  // In status mode draw muted paths first, then reported runs, then the selection.
  let colors = new Map<RunStatus, string>()
  let paths = [...SKI_RUNS.entries()]
  let rank = (i: number) => {
    if (selected && selected === RUN_LABELS[i]) return 2
    return grooming?.runs[i]?.status === 'Not reported' ? 0 : 1
  }
  if (layer === 'status') {
    for (let status of Object.keys(statusColors) as RunStatus[]) colors.set(status, resolveColor(statusColors[status]))
    paths.sort(([a], [b]) => rank(a) - rank(b))
  }
  let diffColors: Record<string, string> = {
    green: isDark ? 'rgba(46, 175, 96, 0.82)' : 'rgba(26, 138, 68, 0.82)',
    blue: isDark ? 'rgba(66, 148, 245, 0.82)' : 'rgba(28, 104, 212, 0.82)',
    black: isDark ? 'rgba(38, 48, 64, 0.78)' : 'rgba(30, 36, 46, 0.72)',
    double: isDark ? 'rgba(24, 30, 42, 0.85)' : 'rgba(18, 22, 30, 0.8)',
  }
  for (let [i, run] of paths) {
    ctx.beginPath()
    run.p.forEach(([lat, lon], idx) => {
      let [x, y] = toPX(lat, lon)
      if (idx === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    })
    if (layer === 'status') {
      let status = grooming?.runs[i]?.status ?? 'Not reported'
      let highlighted = rank(i) === 2
      if (highlighted) {
        ctx.setLineDash([])
        ctx.lineWidth = 14
        ctx.strokeStyle = resolveColor('var(--ink)')
        ctx.stroke()
        ctx.lineWidth = 11
        ctx.strokeStyle = snowColor
        ctx.stroke()
      }
      ctx.globalAlpha = selected && !highlighted ? 0.35 : 1
      ctx.strokeStyle = colors.get(status)!
      ctx.lineWidth = highlighted ? 7 : status === 'Not reported' ? 2 : 5.5
      ctx.setLineDash(status === 'Closed' ? [10, 11] : status === 'Not reported' ? [1, 6] : [])
      ctx.stroke()
      ctx.globalAlpha = 1
    } else if (layer === 'groomed') {
      if (grooming?.runs[i]?.groomed) {
        // Luminous corduroy gold highlight for actively groomed runs
        ctx.strokeStyle = 'rgba(244, 196, 78, 0.96)'
        ctx.lineWidth = 6.5
        ctx.setLineDash([])
        ctx.stroke()
      } else {
        // Muted ungroomed / closed run line so groomed runs pop unmistakably
        ctx.strokeStyle = isDark ? 'rgba(90, 104, 122, 0.5)' : 'rgba(100, 114, 132, 0.45)'
        ctx.lineWidth = 1.6
        ctx.setLineDash([3, 4])
        ctx.stroke()
      }
    } else {
      ctx.strokeStyle = diffColors[run.d] ?? diffColors.blue!
      ctx.lineWidth = run.g ? 1.8 : 2.4
      ctx.setLineDash(run.g ? [4, 4] : [])
      ctx.stroke()
    }
  }
  ctx.setLineDash([])

  let tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  tex.needsUpdate = true
  return tex
}

function createTopoMaterial(trailTex: THREE.CanvasTexture, isDark: boolean): THREE.ShaderMaterial {
  // Painted ski trail-map shader: combines the carved tree-vs-ski-run texture with
  // alpine hillshading, cool glacier-blue shadows, granite cliff faces, 100m/300m contours,
  // and optional Outmap-style 30°+ slope-angle shading.
  return new THREE.ShaderMaterial({
    uniforms: {
      uTrailMap: { value: trailTex },
      uKeyDir: { value: new THREE.Vector3(-0.72, 0.56, -0.4).normalize() },
      uShadeTint: { value: new THREE.Color(isDark ? '#5878a0' : '#7ea2cc') },
      uRock: { value: new THREE.Color(isDark ? '#4d5664' : '#6c7584') },
      uContour: { value: new THREE.Color(isDark ? '#18283a' : '#2d4661') },
      uContourAlpha: { value: isDark ? 0.34 : 0.28 },
      uSkyColor: { value: new THREE.Color(isDark ? '#182330' : '#dceaf6') },
      uShowSlope: { value: 0 },
    },
    vertexShader: `
      attribute float aElevation;
      varying float vEle;
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      void main() {
        vEle = aElevation;
        vUv = uv;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform sampler2D uTrailMap;
      uniform vec3 uKeyDir;
      uniform vec3 uShadeTint;
      uniform vec3 uRock;
      uniform vec3 uContour;
      uniform float uContourAlpha;
      uniform vec3 uSkyColor;
      uniform float uShowSlope;
      varying float vEle;
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;

      float contourLine(float val, float stepSize, float thickness) {
        float scaled = val / stepSize;
        float dist = abs(fract(scaled - 0.5) - 0.5) / max(fwidth(scaled), 0.0001);
        return 1.0 - smoothstep(0.0, thickness, dist);
      }

      void main() {
        vec3 n = normalize(vWorldNormal);
        float sun = clamp(dot(n, uKeyDir) * 0.65 + 0.50, 0.0, 1.0);
        float slope = 1.0 - clamp(n.y, 0.0, 1.0);

        // Sample the carved tree-vs-ski-run trail map texture.
        // CanvasTexture has flipY=true by default (canvas top=North -> uv.y=1.0), matching PlaneGeometry after rotateX(-PI/2).
        vec3 mapCol = texture2D(uTrailMap, vUv).rgb;

        // Alpine hillshading: sunlit slopes stay bright, shaded bowls pick up cool glacier blue
        vec3 lit = mapCol * (0.64 + 0.44 * sun);
        vec3 col = mix(mix(lit, uShadeTint * 0.72, 0.34), lit, smoothstep(0.22, 0.85, sun));

        // Exposed granite cliff bands on very steep high-alpine slopes
        float rockMask = smoothstep(0.32, 0.55, slope) * smoothstep(1550.0, 2000.0, vEle);
        col = mix(col, uRock * (0.68 + 0.42 * sun), rockMask * 0.62);

        // Optional Outmap-style avalanche slope-angle shading (28°-35° yellow, 35°-40° orange, 40°-45° red, 45°+ violet)
        if (uShowSlope > 0.5) {
          float horiz = length(n.xz) / 1.45;
          float deg = degrees(atan(horiz, max(n.y, 0.001)));
          vec3 sCol = vec3(0.0);
          float sAlpha = 0.0;
          if (deg >= 45.0) { sCol = vec3(0.58, 0.22, 0.78); sAlpha = 0.62; }
          else if (deg >= 40.0) { sCol = vec3(0.88, 0.22, 0.20); sAlpha = 0.58; }
          else if (deg >= 35.0) { sCol = vec3(0.95, 0.54, 0.14); sAlpha = 0.52; }
          else if (deg >= 28.0) { sCol = vec3(0.96, 0.84, 0.20); sAlpha = 0.44; }
          col = mix(col, sCol, sAlpha);
        }

        // Crisp 100m minor & 300m major elevation contours
        float minor = contourLine(vEle, 100.0, 1.05) * uContourAlpha * 0.52;
        float major = contourLine(vEle, 300.0, 1.4) * uContourAlpha * 1.05;
        float c = clamp(max(minor, major), 0.0, 0.48);
        col = mix(col, uContour, c);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  })
}

export const ZoneMap3D = clientEntry(import.meta.url, function ZoneMap3D(handle: Handle<ZoneMap3DProps>) {
  let sectionEl: HTMLElement | undefined
  let stageEl: HTMLDivElement | undefined
  let controlsEl: HTMLDivElement | undefined
  let canvasEl: HTMLCanvasElement | undefined
  let layer: TrailLayer = 'none'
  let selected = ''
  let isFullscreen = false
  let pins: ProjectedPin[] = []
  let landmarks: ProjectedLandmark[] = []
  let stageSize = { w: 960, h: 400 }
  let setLayerFn: ((mode: TrailLayer) => void) | null = null
  let selectRunFn: ((label: string) => void) | null = null
  let toggleFullscreenFn: (() => void) | null = null
  let zoomByFn: ((factor: number) => void) | null = null

  handle.queueTask(() => {
    if (handle.signal.aborted || !stageEl || !canvasEl) return

    let grid = decodeElevationGrid()
    let isDark = window.matchMedia('(prefers-color-scheme: dark)').matches

    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ canvas: canvasEl, antialias: true, alpha: true, powerPreference: 'high-performance' })
    } catch {
      return
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))

    let scene = new THREE.Scene()
    let camera = new THREE.PerspectiveCamera(34, 2, 0.1, 40)

    let { grooming } = handle.props

    // Real Mount Mackenzie DEM mesh (100% unmodified elevations) + 360° architectural cutaway plinth
    let terrainGeo = buildTerrainGeometry(grid)
    let trailTex = buildTrailMapTexture(grid, isDark, layer, grooming, selected)
    let terrainMat = createTopoMaterial(trailTex, isDark)
    let terrainMesh = new THREE.Mesh(terrainGeo, terrainMat)
    scene.add(terrainMesh)

    let plinthGeo = buildPlinthSkirtGeometry(grid)
    let plinthMat = createPlinthMaterial(isDark)
    let plinthMesh = new THREE.Mesh(plinthGeo, plinthMat)
    scene.add(plinthMesh)

    // Thick, unmistakable 3D lift cables (TubeGeometry — WebGL caps Line at 1px) + station terminals
    let liftMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ef4426') })
    let liftHaloMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#1a1d24') })
    let liftMeshes: THREE.Mesh[] = []
    let terminalGeo = new THREE.CylinderGeometry(0.036, 0.036, 0.09, 10)

    for (let lift of RESORT_LIFTS) {
      let pts: THREE.Vector3[] = []
      for (let s = 0; s < lift.points.length - 1; s++) {
        let [lat0, lon0] = lift.points[s]!
        let [lat1, lon1] = lift.points[s + 1]!
        let steps = 16
        for (let k = s === 0 ? 0 : 1; k <= steps; k++) {
          let t = k / steps
          let lat = lat0 + (lat1 - lat0) * t
          let lon = lon0 + (lon1 - lon0) * t
          let [x, z] = latLonToXZ(lat, lon)
          let y = eleToY(sampleHeightM(grid, lat, lon)) + 0.06
          pts.push(new THREE.Vector3(x, y, z))
        }
      }
      let curve = new THREE.CatmullRomCurve3(pts)
      let radius = lift.kind === 'gondola' ? 0.024 : 0.019
      let tubeGeo = new THREE.TubeGeometry(curve, pts.length * 2, radius, 6, false)
      let tubeMesh = new THREE.Mesh(tubeGeo, liftMat)
      scene.add(tubeMesh)
      liftMeshes.push(tubeMesh)

      // Top & bottom lift terminal markers
      for (let endPt of [pts[0]!, pts[pts.length - 1]!]) {
        let post = new THREE.Mesh(terminalGeo, liftHaloMat)
        post.position.set(endPt.x, endPt.y - 0.01, endPt.z)
        scene.add(post)
        let cap = new THREE.Mesh(terminalGeo, liftMat)
        cap.scale.set(0.72, 0.45, 0.72)
        cap.position.set(endPt.x, endPt.y + 0.035, endPt.z)
        scene.add(cap)
      }
    }

    let zoneWorldPoints = new Map<string, THREE.Vector3>()
    for (let [name, coord] of Object.entries(ZONE_COORDS)) {
      let [x, z] = latLonToXZ(coord.lat, coord.lon)
      let y = eleToY(sampleHeightM(grid, coord.lat, coord.lon)) + 0.025
      zoneWorldPoints.set(name, new THREE.Vector3(x, y, z))
    }

    let landmarkWorldPoints = CLEAN_LANDMARKS.map((lm) => {
      let [x, z] = latLonToXZ(lm.lat, lm.lon)
      let y = eleToY(sampleHeightM(grid, lm.lat, lm.lon)) + 0.06
      return { ...lm, pos: new THREE.Vector3(x, y, z) }
    })

    // Camera orbit state with smooth damping
    let target = new THREE.Vector3(0.35, 1.32, 0.22)
    let cur = { az: -1.18, el: 0.21, dist: 6.8 }
    let goal = { ...cur }
    let raycaster = new THREE.Raycaster()
    let needsRender = true
    let animFrame = 0
    let visible = true

    function refreshLayer(repaintTrails: boolean) {
      if (repaintTrails) {
        let nextTex = buildTrailMapTexture(grid, isDark, layer, grooming, selected)
        terrainMat.uniforms.uTrailMap!.value = nextTex
        trailTex.dispose()
        trailTex = nextTex
      }
      needsRender = true
      scheduleFrame()
      handle.update()
    }

    selectRunFn = (label) => {
      selected = label
      refreshLayer(true)
    }

    setLayerFn = (mode) => {
      if (layer === mode) return
      let repaintTrails = usesRunReport(layer) || usesRunReport(mode)
      layer = mode
      selected = ''
      // Neutral lift lines keep the red closure markings distinct.
      liftMat.color.set(layer === 'status' ? resolveColor('var(--ink-2)') : '#ef4426')
      terrainMat.uniforms.uShowSlope!.value = layer === 'slope' ? 1 : 0
      refreshLayer(repaintTrails)
    }

    zoomByFn = (factor: number) => {
      goal.dist = Math.min(MAX_ZOOM_DIST, Math.max(MIN_ZOOM_DIST, goal.dist * factor))
      needsRender = true
      scheduleFrame()
    }

    let setFullscreenState = (next: boolean) => {
      if (isFullscreen === next) return
      isFullscreen = next
      document.body.style.overflow = next ? 'hidden' : ''
      handle.update()
      handle.queueTask(() => resize())
    }

    toggleFullscreenFn = () => {
      let next = !isFullscreen
      if (next) {
        setFullscreenState(true)
        if (sectionEl?.requestFullscreen) {
          sectionEl.requestFullscreen().catch(() => {
            // CSS fixed-viewport fullscreen already active as fallback (e.g., iOS Safari).
          })
        }
      } else {
        setFullscreenState(false)
        if (document.fullscreenElement === sectionEl && document.exitFullscreen) {
          document.exitFullscreen().catch(() => {})
        }
      }
    }

    let onFullscreenChange = () => {
      if (!document.fullscreenElement && isFullscreen) {
        setFullscreenState(false)
      }
    }
    let onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isFullscreen) {
        toggleFullscreenFn?.()
      }
    }
    document.addEventListener('fullscreenchange', onFullscreenChange)
    document.addEventListener('keydown', onKeyDown)

    function updateCamera() {
      let cosEl = Math.cos(cur.el)
      camera.position.set(
        target.x + Math.sin(cur.az) * cosEl * cur.dist,
        target.y + Math.sin(cur.el) * cur.dist,
        target.z + Math.cos(cur.az) * cosEl * cur.dist,
      )
      camera.lookAt(target)
      camera.updateMatrixWorld()
    }

    function projectOverlay() {
      let w = stageSize.w
      let h = stageSize.h
      let nextPins: ProjectedPin[] = []
      let occludedIndices: number[] = []

      for (let zone of layer === 'zones' ? handle.props.zones : []) {
        let wp = zoneWorldPoints.get(zone.name)
        if (!wp) continue

        let projected = wp.clone().project(camera)
        let sx = (projected.x * 0.5 + 0.5) * w
        let sy = (-projected.y * 0.5 + 0.5) * h
        let inView = projected.z >= -1 && projected.z <= 1 && sx >= -40 && sx <= w + 40 && sy >= -40 && sy <= h + 40

        // Raycast from camera to the terrain point to detect if Mount Mackenzie's ridge hides this zone.
        let dir = wp.clone().sub(camera.position)
        let distToPoint = dir.length()
        raycaster.set(camera.position, dir.normalize())
        let hits = raycaster.intersectObject(terrainMesh, false)
        let occluded = hits.length > 0 && hits[0]!.distance < distToPoint - 0.12

        let idx = nextPins.length
        nextPins.push({
          zone,
          x: Math.min(w - 90, Math.max(90, sx)),
          y: Math.min(h - 32, Math.max(28, sy)),
          anchorX: sx,
          anchorY: sy,
          occluded,
          visible: inView,
        })
        if (occluded && inView) occludedIndices.push(idx)
      }

      // First separate front-side visible pins gently so none touch
      let frontPins = nextPins.filter((p) => p.visible && !p.occluded).sort((a, b) => a.y - b.y)
      for (let i = 1; i < frontPins.length; i++) {
        let a = frontPins[i - 1]!
        let b = frontPins[i]!
        if (Math.abs(a.x - b.x) < 135 && Math.abs(b.y - a.y) < 38) {
          b.y = Math.min(h - 28, a.y + 38)
        }
      }

      // Position occluded zones as crisp sky callouts in open sky, steering clear of front-side pins
      // so leader lines connect cleanly down to the hidden bowl without ever covering another label.
      occludedIndices.sort((a, b) => nextPins[a]!.anchorX - nextPins[b]!.anchorX)
      let isNarrow = w < 640
      let padLeft = isNarrow ? 92 : 195
      let padRight = isNarrow ? 92 : 240
      let skyTop = isNarrow ? 78 : w < 1080 ? 62 : 34
      for (let k = 0; k < occludedIndices.length; k++) {
        let pin = nextPins[occludedIndices[k]!]!
        let desiredY = skyTop + (k % 2) * 34
        let desiredX = Math.min(w - padRight, Math.max(padLeft, pin.anchorX))

        // If a front-side pin (like Subpeak) is right underneath/near this sky slot, shift horizontally into open sky
        let hitsFront = (cx: number, cy: number) =>
          frontPins.some((fp) => Math.abs(fp.x - cx) < (isNarrow ? 115 : 155) && Math.abs(fp.y - cy) < 40)
        if (hitsFront(desiredX, desiredY)) {
          let shift = isNarrow ? 120 : 175
          let rightX = Math.min(w - padRight, desiredX + shift)
          let leftX = Math.max(padLeft, desiredX - shift)
          if (!hitsFront(rightX, desiredY)) desiredX = rightX
          else if (!hitsFront(leftX, desiredY)) desiredX = leftX
        }

        if (k > 0) {
          let prev = nextPins[occludedIndices[k - 1]!]!
          let minGap = isNarrow ? 130 : 176
          if (Math.abs(desiredX - prev.x) < minGap && Math.abs(desiredY - prev.y) < 34) {
            desiredX = Math.min(w - padRight, prev.x + minGap)
          }
        }
        pin.x = desiredX
        pin.y = desiredY
      }

      let nextLandmarks: ProjectedLandmark[] = []
      // The overlay selector can wrap onto a second row on small screens.
      let labelTop = controlsEl ? controlsEl.offsetTop + controlsEl.offsetHeight + 24 : 28
      for (let lm of landmarkWorldPoints) {
        let p = lm.pos.clone().project(camera)
        let sx = (p.x * 0.5 + 0.5) * w
        let sy = (-p.y * 0.5 + 0.5) * h
        let dir = lm.pos.clone().sub(camera.position)
        let dist = dir.length()
        raycaster.set(camera.position, dir.normalize())
        let hits = raycaster.intersectObject(terrainMesh, false)
        let isHidden = hits.length > 0 && hits[0]!.distance < dist - 0.12
        // Hide landmark if it would collide with any zone pin
        let collides = nextPins.some((pin) => pin.visible && Math.abs(pin.x - sx) < 120 && Math.abs(pin.y - sy) < 30)
        nextLandmarks.push({
          name: lm.name,
          ele: lm.ele,
          x: sx,
          y: sy,
          visible: !isHidden && !collides && p.z >= -1 && p.z <= 1 && sx > 60 && sx < w - 60 && sy > labelTop && sy < h - 24,
        })
      }

      pins = nextPins
      landmarks = nextLandmarks
      handle.update()
    }

    function renderFrame() {
      animFrame = 0
      if (!visible) return

      let ease = 0.16
      let dAz = goal.az - cur.az
      let dEl = goal.el - cur.el
      let dDist = goal.dist - cur.dist

      if (Math.abs(dAz) > 0.0008 || Math.abs(dEl) > 0.0008 || Math.abs(dDist) > 0.001) {
        cur.az += dAz * ease
        cur.el += dEl * ease
        cur.dist += dDist * ease
        needsRender = true
      }

      if (needsRender) {
        needsRender = false
        updateCamera()
        renderer.render(scene, camera)
        projectOverlay()
      }

      if (Math.abs(goal.az - cur.az) > 0.0008 || Math.abs(goal.el - cur.el) > 0.0008 || Math.abs(goal.dist - cur.dist) > 0.001) {
        scheduleFrame()
      }
    }

    function scheduleFrame() {
      if (!animFrame && visible) {
        animFrame = requestAnimationFrame(renderFrame)
      }
    }

    function resize() {
      if (!stageEl) return
      let rect = stageEl.getBoundingClientRect()
      let w = Math.max(1, Math.round(rect.width))
      let h = Math.max(1, Math.round(rect.height))
      stageSize = { w, h }
      camera.fov = w < 640 ? 44 : 34
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      renderer.setSize(w, h, false)
      needsRender = true
      scheduleFrame()
    }

    // Bind pointer orbit dragging, wheel zoom, and 2-finger pinch zoom exclusively to <canvas>.
    let activePointers = new Map<number, { x: number; y: number }>()
    let lastPinchDist = 0
    let tap: { x: number; y: number } | null = null

    let onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      tap = layer === 'status' && activePointers.size === 1 ? { x: e.clientX, y: e.clientY } : null
      canvasEl?.setPointerCapture(e.pointerId)
      if (activePointers.size === 2) {
        let [a, b] = [...activePointers.values()]
        lastPinchDist = Math.hypot(a!.x - b!.x, a!.y - b!.y)
      }
    }
    let onPointerMove = (e: PointerEvent) => {
      let prev = activePointers.get(e.pointerId)
      if (!prev) return
      if (tap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 5) tap = null
      let dx = e.clientX - prev.x
      let dy = e.clientY - prev.y
      prev.x = e.clientX
      prev.y = e.clientY
      if (activePointers.size === 1) {
        goal.az -= dx * 0.0065
        goal.el = Math.min(1.18, Math.max(0.14, goal.el + dy * 0.0055))
        needsRender = true
        scheduleFrame()
      } else if (activePointers.size === 2) {
        let [a, b] = [...activePointers.values()]
        let dist = Math.hypot(a!.x - b!.x, a!.y - b!.y)
        if (lastPinchDist > 0 && dist > 0) {
          goal.dist = Math.min(MAX_ZOOM_DIST, Math.max(MIN_ZOOM_DIST, goal.dist * (lastPinchDist / dist)))
          needsRender = true
          scheduleFrame()
        }
        lastPinchDist = dist
      }
    }
    let onPointerUp = (e: PointerEvent) => {
      if (tap && e.type === 'pointerup' && canvasEl) {
        let rect = canvasEl.getBoundingClientRect()
        let x = (e.clientX - rect.left) / rect.width
        let y = (e.clientY - rect.top) / rect.height
        raycaster.setFromCamera(new THREE.Vector2(2 * x - 1, 1 - 2 * y), camera)
        let point = raycaster.intersectObject(terrainMesh, false)[0]?.point
        let i = point ? nearestRun(point.x, point.z) : -1
        selectRunFn?.(RUN_LABELS[i] ?? '')
      }
      tap = null
      activePointers.delete(e.pointerId)
      if (activePointers.size < 2) lastPinchDist = 0
      try {
        canvasEl?.releasePointerCapture(e.pointerId)
      } catch {}
    }
    let onWheel = (e: WheelEvent) => {
      e.preventDefault()
      let factor = e.deltaY > 0 ? 1.09 : 0.91
      goal.dist = Math.min(MAX_ZOOM_DIST, Math.max(MIN_ZOOM_DIST, goal.dist * factor))
      needsRender = true
      scheduleFrame()
    }

    canvasEl.addEventListener('pointerdown', onPointerDown)
    canvasEl.addEventListener('pointermove', onPointerMove)
    canvasEl.addEventListener('pointerup', onPointerUp)
    canvasEl.addEventListener('pointercancel', onPointerUp)
    canvasEl.addEventListener('wheel', onWheel, { passive: false })

    let resizeObserver = new ResizeObserver(resize)
    resizeObserver.observe(stageEl)

    let intersection = new IntersectionObserver((entries) => {
      visible = entries.some((entry) => entry.isIntersecting)
      if (visible) {
        needsRender = true
        scheduleFrame()
      }
    })
    intersection.observe(stageEl)

    let scheme = window.matchMedia('(prefers-color-scheme: dark)')
    let onScheme = () => {
      isDark = scheme.matches
      let nextTex = buildTrailMapTexture(grid, isDark, layer, grooming, selected)
      let nextMat = createTopoMaterial(nextTex, isDark)
      nextMat.uniforms.uShowSlope!.value = layer === 'slope' ? 1 : 0
      if (layer === 'status') liftMat.color.set(resolveColor('var(--ink-2)'))
      terrainMesh.material = nextMat
      terrainMat.dispose()
      trailTex.dispose()
      trailTex = nextTex
      terrainMat = nextMat
      let nextPlinthMat = createPlinthMaterial(isDark)
      plinthMesh.material = nextPlinthMat
      plinthMat.dispose()
      plinthMat = nextPlinthMat
      needsRender = true
      scheduleFrame()
    }
    scheme.addEventListener('change', onScheme)

    resize()

    handle.signal.addEventListener('abort', () => {
      if (animFrame) cancelAnimationFrame(animFrame)
      canvasEl?.removeEventListener('pointerdown', onPointerDown)
      canvasEl?.removeEventListener('pointermove', onPointerMove)
      canvasEl?.removeEventListener('pointerup', onPointerUp)
      canvasEl?.removeEventListener('pointercancel', onPointerUp)
      canvasEl?.removeEventListener('wheel', onWheel)
      document.removeEventListener('fullscreenchange', onFullscreenChange)
      document.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = ''
      resizeObserver.disconnect()
      intersection.disconnect()
      scheme.removeEventListener('change', onScheme)
      terrainGeo.dispose()
      trailTex.dispose()
      terrainMat.dispose()
      plinthGeo.dispose()
      plinthMat.dispose()
      liftMat.dispose()
      liftHaloMat.dispose()
      terminalGeo.dispose()
      for (let m of liftMeshes) m.geometry.dispose()
      renderer.dispose()
    })
  })

  return () => {
    let { summary, reportUrl, grooming } = handle.props
    let statusMode = layer === 'status'
    let showZones = layer === 'zones'
    let hasOccluded = showZones && pins.some((p) => p.visible && p.occluded)
    return (
      <section
        class={isFullscreen ? 'panel fullscreen' : 'panel'}
        aria-label="Mount Mackenzie 3D terrain, run and zone status"
        mix={[style, ref((node) => (sectionEl = node))]}
      >
        <div class="stage" mix={ref((node) => (stageEl = node))}>
          <canvas aria-hidden="true" mix={ref((node) => (canvasEl = node))}></canvas>

          {showZones ? (
            <svg class="leaders" viewBox={`0 0 ${stageSize.w} ${stageSize.h}`} preserveAspectRatio="none" aria-hidden="true">
              {pins.map((p) => {
                if (!p.visible || !p.occluded) return null
                let tone = p.zone.state === 'open' ? 'var(--up)' : p.zone.state === 'closed' ? 'var(--down)' : 'var(--warn)'
                return (
                  <g key={`ldr-${p.zone.name}`}>
                    <line
                      x1={p.x}
                      y1={p.y + 15}
                      x2={p.anchorX}
                      y2={p.anchorY}
                      stroke={tone}
                      stroke-width="1.25"
                      stroke-dasharray="3 3"
                      opacity="0.9"
                    />
                    <circle cx={p.anchorX} cy={p.anchorY} r="3.5" fill="none" stroke={tone} stroke-width="1.5" opacity="0.75" />
                  </g>
                )
              })}
            </svg>
          ) : null}

          <div class="pins">
            {landmarks.map((lm) =>
              lm.visible ? (
                <div
                  key={`lm-${lm.name}`}
                  class="landmark"
                  style={{ transform: `translate(${lm.x.toFixed(1)}px, ${(lm.y - 8).toFixed(1)}px) translate(-50%, -100%)` }}
                >
                  ▲ {lm.name} {lm.ele}m
                </div>
              ) : null,
            )}
            {showZones
              ? pins.map((p) =>
                  p.visible ? (
                    <div
                      key={p.zone.name}
                      class={`pin ${p.zone.state}${p.occluded ? ' sky' : ''}`}
                      style={{ transform: `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) translate(-50%, -50%)` }}
                    >
                      <i aria-hidden="true"></i>
                      <span class="lbl">
                        <b>
                          {p.zone.name}
                          {p.occluded ? <span class="behind">far aspect</span> : null}
                        </b>
                        <small>{p.zone.label}</small>
                      </span>
                    </div>
                  ) : null,
                )
              : null}
          </div>

          <div class="hud-left" aria-hidden="true">
            <div>
              <b>{TERRAIN_MAX_M}M</b>Mt. Mackenzie DEM
            </div>
            <div>
              <b>100M</b>Contour interval
            </div>
          </div>

          <div class="hud-controls" role="radiogroup" aria-label="Map overlay" mix={ref((node) => (controlsEl = node))}>
            {LAYERS.map(([mode, label]) => (
              <label key={mode}>
                <input
                  type="radio"
                  name="mountain-overlay"
                  value={mode}
                  checked={layer === mode}
                  disabled={mode === 'zones' ? !handle.props.zones.length : usesRunReport(mode) && !grooming}
                  mix={on('change', () => setLayerFn?.(mode))}
                />
                {label}
              </label>
            ))}
          </div>

          <div class="hud-zoom" role="group" aria-label="Viewport controls">
            <button
              type="button"
              class="fs-btn"
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
              aria-pressed={isFullscreen}
              mix={on('click', () => toggleFullscreenFn?.())}
            >
              {isFullscreen ? (
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
                  <path d="M8 3v5H3M16 3v5h5M8 21v-5H3M16 21v-5h5" />
                </svg>
              ) : (
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
                  <path d="M3 8V3h5M21 8V3h-5M3 16v5h5M21 16v5h-5" />
                </svg>
              )}
            </button>
            <button type="button" aria-label="Zoom in" mix={on('click', () => zoomByFn?.(0.82))}>
              +
            </button>
            <button type="button" aria-label="Zoom out" mix={on('click', () => zoomByFn?.(1.22))}>
              −
            </button>
          </div>

          {statusMode && grooming ? (
            <select
              class="run-picker"
              aria-label="Run status by section"
              mix={on('change', (event) => selectRunFn?.(event.currentTarget.value))}
            >
              <option value="" selected={!selected}>Tap a run or choose a section</option>
              {RUN_CHOICES.map(([name, i]) => (
                <option key={i} value={name} selected={selected === name}>
                  {grooming.runs[i]?.status} · {name}
                </option>
              ))}
            </select>
          ) : (
            <div class="drag-hint" aria-hidden="true">
              Drag to orbit · Scroll to zoom
            </div>
          )}
        </div>

        <div class="legend">
          {statusMode ? (
            (Object.keys(statusColors) as RunStatus[]).map((status) => (
              <span key={status} class="status-key">
                <em data-status={status} style={{ color: statusColors[status] }}></em>{status}
              </span>
            ))
          ) : showZones ? (
            <>
              <span class="open">
                <i></i>Open
              </span>
              <span class="closed">
                <i></i>Closed
              </span>
            </>
          ) : null}
          <span class="lift-key">
            <em style={statusMode ? { background: 'var(--ink-2)' } : undefined}></em>Lifts
          </span>
          {!statusMode ? (
            <>
              <span class="tree-key"><em></em>Trees</span>
              <span class="run-key"><em></em>Ski runs</span>
            </>
          ) : null}
          {!grooming ? <span>Run status unavailable</span> : null}
          {layer === 'groomed' ? (
            <span class="groom-key">
              <em></em>
              {grooming ? `${grooming.groomedCount} of ${grooming.totalCount} sections groomed` : 'Groomed'}
            </span>
          ) : null}
          {hasOccluded ? (
            <span class="sky-key">
              <em></em>Behind ridge
            </span>
          ) : null}
          {showZones ? <span>Zones · {summary}</span> : null}
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a>
          <a class="more" href={usesRunReport(layer) ? grooming?.source : reportUrl} target="_blank" rel="noopener">
            Resort report <ChevronRight />
          </a>
        </div>
      </section>
    )
  }
})
