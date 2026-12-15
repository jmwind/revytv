// Single entry for the browser's tree-shaken Three.js build. Node imports
// these same exports from the original package for SSR and tests.
export {
  RepeatWrapping, BackSide, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture,
  CatmullRomCurve3, Color, CylinderGeometry, DirectionalLight, DynamicDrawUsage,
  Group, HemisphereLight, InstancedMesh, MathUtils, Matrix4, Mesh, MeshPhongMaterial,
  OrthographicCamera, PerspectiveCamera, PlaneGeometry, Raycaster, Scene,
  ShaderMaterial, SphereGeometry, Texture, TubeGeometry, Vector2, Vector3,
  WebGLRenderer, WebGLRenderTarget,
} from 'three'
export { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
