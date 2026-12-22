"""Sample NRCan elevations and Sentinel-2 reflectance in the map's geographic grid."""
from pathlib import Path
from sys import argv

import numpy as np
import rasterio
from rasterio.transform import from_bounds
from rasterio.warp import reproject, Resampling, transform_bounds
from rasterio.windows import Window

out = Path(argv[1])
out.mkdir(parents=True, exist_ok=True)
elevation = 'https://canelevation-dem.s3.ca-central-1.amazonaws.com'
sentinel = 'https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/11/U/MS/2025/2/S2C_11UMS_20250207_0_L2A'
resort = (-118.176, 50.936, -118.062, 51.006)
valley = (-118.404, 50.796, -117.834, 51.146)


def sample(url, name, bounds, size, step=1):
    # Range-read just the local window from each cloud optimized GeoTIFF.
    with rasterio.open(url) as src:
        w = src.window(*transform_bounds('EPSG:4326', src.crs, *bounds))
        w = Window(int(w.col_off)-8, int(w.row_off)-8, int(w.width)+17, int(w.height)+17)
        h, width = int(w.height/step), int(w.width/step)
        data = src.read(1, window=w, out_shape=(h, width), boundless=True)
        transform = src.window_transform(w) * rasterio.Affine.scale(w.width/width, w.height/h)
        grid = np.zeros((size, size), dtype=np.float32)
        reproject(data, grid, src_transform=transform, src_crs=src.crs, src_nodata=src.nodata,
                  dst_crs='EPSG:4326', dst_transform=from_bounds(*bounds, size, size),
                  resampling=Resampling.bilinear, dst_nodata=0)
        grid.astype('<f4').tofile(out / f'geo-{name}.bin')


with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif',
                  GDAL_HTTP_MAX_RETRY='2'):
    sample(f'{elevation}/mrdem-30/mrdem-30-dtm.tif', 'far-dtm', valley, 1536)
    sample(f'{elevation}/mrdem-30/mrdem-30-dsm.tif', 'far-dsm', valley, 1536)
    for band in ('dtm', 'dsm'):
        sample(f'{elevation}/hrdem-mosaic-2m/2_4-mosaic-2m-{band}.tif', f'near-{band}', resort, 4096)
    for band, name in [('B04', 'red'), ('B03', 'green'), ('B02', 'blue'), ('B08', 'nir')]:
        sample(f'{sentinel}/{band}.tif', f'winter-{name}', valley, 2048, 2)
        sample(f'{sentinel}/{band}.tif', f'snow-{name}', resort, 1024)
