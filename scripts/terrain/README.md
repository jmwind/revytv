# Mount Mackenzie map assets

The site serves the finished files in `public/terrain/`. The following steps are only
needed to regenerate them. They do not run during a request or deployment.

## Sources

* Contains modified Copernicus Sentinel data 2025. The local and regional textures use
  the same [Sentinel-2 L2A acquisition](https://earth-search.aws.element84.com/v1/collections/sentinel-2-l2a/items/S2C_11UMS_20250207_0_L2A)
  on February 7, 2025. The red, green and blue bands have a native spacing of 10 m.
* Contains information licensed under the [Open Government Licence – Canada](https://open.canada.ca/en/open-government-licence-canada).
  Natural Resources Canada supplies the [HRDEM Mosaic](https://open.canada.ca/data/dataset/0fe65119-e96e-4a57-8bfe-9d9245fba06b)
  ground and surface models (2 m) and the [CanElevation](https://registry.opendata.aws/canelevation-dem/)
  regional ground model (30 m). Where lidar is absent, regional elevation fills the gap.
* Lift and run geometry comes from [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)
  and lives separately in `app/ui/public/mackenzie-terrain.ts`.

## Rebuild

From the repository root, with Python 3.12 and Node 24, create a temporary workspace
for the GIS tools and intermediate rasters. The first script needs internet access.

```sh
work=$(mktemp -d)
python3 -m venv "$work/venv"
"$work/venv/bin/pip" install rasterio==1.5.2 numpy==2.5.5
npm install --prefix "$work" sharp@0.35.6
"$work/venv/bin/python" scripts/terrain/sample.py "$work"
NODE_PATH="$work/node_modules" node scripts/terrain/build.cjs "$work"
NODE_PATH="$work/node_modules" node scripts/terrain/mobile.cjs
npm test
```

The sampler reprojects the source windows to north-up longitude and latitude grids.
The build combines satellite reflectance with lidar canopy height, relief and simulated
winter sunlight. The full view uses a 4096-pixel resort texture and a 2048-pixel valley texture. Snow cover
and shadowing are illustrative. The camera and sky are rendered in Three.js.

`mackenzie.bin` holds the 321 × 321 regional grid and 513 × 513 resort grid in order.
Each north-to-south row starts with an elevation in metres followed by signed
little-endian 16-bit differences, with gzip compression over both grids. The resort
covers the middle fifth of each axis of the regional grid. Keep the bounds and grid
sizes in sync with `app/ui/public/terrain-data.ts`.

## Small screens and slow networks

Run `mobile.cjs` with the same Sharp installation to rebuild just the lightweight
assets from the checked-in full-size files. It selects every fourth elevation
sample in both axes, retaining the mesh boundaries. The resulting 81 × 81
regional grid and 129 × 129 resort grid use the same encoding. The local and
valley tiles are 768 and 384 pixels, with a 208-pixel preview. The lossless
slope overlay uses the full grid's vertex normals and the same four bands as
the full-size shader. The browser only requests it on selection.

The compact path applies to small viewports, coarse primary pointers, data
saver and connections reporting slow speeds. It does not automatically
download full-resolution tiles later. Browsers cannot report signal bars.

The npm postinstall script bundles the exports in `app/ui/public/terrain-three.ts`
into `app/generated/terrain-three.js`. Run `npm run postinstall` again if the
export list changes. The Remix asset server fingerprints the bundle in
production and uses the original modules if the generated file is absent.
