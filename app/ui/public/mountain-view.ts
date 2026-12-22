// Lens maths shared by the renderer and the snapshot, without Three.js, so the
// still image can line up with the live map before any 3D code arrives.
export function panelLens(width: number, panelHeight: number) {
  let referenceHeight = Math.max(1, panelHeight - 36)
  let aspect = width / referenceHeight
  let degrees = Math.min(43, Math.max(34, 52 - 8 * aspect))
  let half = (deg: number) => Math.tan(deg * Math.PI / 360)
  return {
    portrait: aspect < 1.28,
    // Leave at least 34 degrees horizontally even on a tall fullscreen phone.
    focal: Math.min(referenceHeight / (2 * half(degrees)), width / (2 * half(34))),
  }
}

// Size and focal length in CSS pixels at which scripts/terrain/snapshot.mjs
// captured each still. Keep in step with that script.
export const SNAPSHOTS = {
  wide: { src: '/terrain/snapshot-wide.avif?v=1', width: 1400, height: 790, focal: panelLens(1400, 640).focal },
  tall: { src: '/terrain/snapshot-tall.avif?v=1', width: 520, height: 510, focal: panelLens(520, 446).focal },
}

// Scale the still so each pixel lands where the opening 3D frame will draw it.
export function snapshotSize(width: number, height: number, panelHeight: number) {
  let { portrait, focal } = panelLens(width, panelHeight)
  let shot = portrait ? SNAPSHOTS.tall : SNAPSHOTS.wide
  let scale = Math.max(focal / shot.focal, width / shot.width, height / shot.height)
  return { src: shot.src, width: shot.width * scale, height: shot.height * scale }
}
