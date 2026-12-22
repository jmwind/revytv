"""Light the winter terrain and plant its forest from lidar.

One sun lights everything: this bake, the trees, the lifts and the sky all use the
direction in app/ui/public/terrain-data.ts. Usage: bake.py <samples> <output>
"""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from sys import argv
import gzip

import numpy as np
from PIL import Image
from scipy import ndimage as nd

src, out = Path(argv[1]), Path(argv[2])
RELIEF = 1.12
WIDTH, DEPTH, EXTENT = 7998, 7787, 5
# Towards the sun: east, up, south. A clear mid-afternoon in February.
SUN = np.array([-0.70, 0.44, 0.56])
SUN /= np.linalg.norm(SUN)
SUNLIGHT = np.array([1.0, 0.87, 0.69]) * 1.46
SKYLIGHT = np.array([0.30, 0.475, 0.80]) * 0.60
SNOW = np.array([0.93, 0.945, 0.965])
PINE = np.array([0.013, 0.027, 0.036])
ROCK = np.array([0.135, 0.128, 0.128])
# Needles return a cooler light than open snow.
NEEDLE_LIGHT = np.array([0.90, 1.0, 1.13])


def read(name):
    data = np.fromfile(src / f'geo-{name}.bin', '<f4')
    return data.reshape(int(data.size ** 0.5), -1)


def ramp(a, b, v):
    t = np.clip((v - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    return a + (b - a) * t


def fit(data, size, order=1):
    n = data.shape[0]
    at = (np.arange(size) + 0.5) * n / size - 0.5
    return nd.map_coordinates(data, np.meshgrid(at, at, indexing='ij'), order=order, mode='nearest')


def shift(a, col, row):
    """Sample a at an integer offset, repeating the border."""
    h, w = a.shape
    return a[np.clip(np.arange(h) + row, 0, h - 1)][:, np.clip(np.arange(w) + col, 0, w - 1)]


def sunlight(caster, receiver, cell, reach, bias):
    """Fraction of a small sun disc visible, by doubling a sheared horizon."""
    light = np.zeros_like(receiver)
    rays = [(0, 0), (0.035, 0.03), (-0.035, 0.03), (0.035, -0.03), (-0.035, -0.03)]
    for turn, lift in rays:
        x, z = SUN[0] - turn * SUN[2], SUN[2] + turn * SUN[0]
        flat = np.hypot(x, z)
        step = min(cell)
        drop = step * (SUN[1] + lift) / flat
        ux, uz = x / flat * step / cell[0], z / flat * step / cell[1]
        high = caster
        n = 1
        while n * step < reach:
            high = np.maximum(high, shift(high, round(n * ux), round(n * uz)) - n * drop)
            n *= 2
        near = shift(high, round(2 * ux), round(2 * uz)) - 2 * drop
        light += 1 - np.clip((near - receiver - bias) / (bias + 1), 0, 1)
    return light / len(rays)


def skyview(caster, receiver, cell, distances, spokes=12):
    """Cosine-weighted open sky above each point."""
    def spoke(k):
        a = 2 * np.pi * k / spokes
        top = np.zeros_like(receiver)
        for d in distances:
            col, row = round(np.cos(a) * d / cell[0]), round(np.sin(a) * d / cell[1])
            top = np.maximum(top, (shift(caster, col, row) - receiver) / d)
        return 1 / (1 + top * top)
    with ThreadPoolExecutor(6) as pool:
        return sum(pool.map(spoke, range(spokes))) / spokes


def normals(z, cell):
    dz, dx = np.gradient(z, cell[1], cell[0])
    length = np.sqrt(1 + dx * dx + dz * dz)
    return (-dx * SUN[0] + SUN[1] - dz * SUN[2]) / length, 1 / length


def noise(size, scale, seed):
    grid = np.random.default_rng(seed).random((size // scale + 3,) * 2).astype('f4')
    return nd.zoom(grid, scale, order=3)[:size, :size] - 0.5


def develop(light, path, quality):
    """Expose, roll off the snow highlights and encode for the display."""
    x = np.maximum(light, 0) * 1.06
    x = np.where(x < 0.4, x, 0.4 + 0.6 * (1 - np.exp(-(x - 0.4) / 0.6)))
    grey = x @ np.array([0.2126, 0.7152, 0.0722])
    x = np.clip(grey[..., None] + (x - grey[..., None]) * 1.2, 0, 1)
    x = np.where(x < 0.0031308, x * 12.92, 1.055 * x ** (1 / 2.4) - 0.055)
    image = Image.fromarray((np.clip(x, 0, 1) * 255 + 0.5).astype('u1'))
    image.save(path, quality=quality, speed=4, subsampling='4:2:0')
    return image


def shade(albedo, facing, visible, sky, bounce=0.0):
    sun = (np.maximum(facing, 0) * visible)[..., None] * SUNLIGHT
    # Sunlit snow across the valley fills the shade with a little warm light.
    return albedo * (sun + sky[..., None] * SKYLIGHT + (0.05 + bounce) * SUNLIGHT)


# The 40 km region. Near-infrared separates trees from shaded snow whatever the
# sun was doing when the satellite passed.
N = 2048
cell = (WIDTH * EXTENT / N, DEPTH * EXTENT / N)
far = fit(read('far-dtm'), N, 3)
z = far * RELIEF
red, green, blue, nir = (read('winter-' + b) for b in ('red', 'green', 'blue', 'nir'))
grey = (red + green + blue) / 3
index = (nir - red) / (nir + red + 300)
stand = fit(read('far-dsm') - read('far-dtm'), N)
trees = np.maximum(ramp(0.05, 0.22, index), ramp(3, 9, stand) * ramp(0.62, 0.42, grey / 9000)) * (1 - ramp(1950, 2250, far))
facing, up = normals(z, cell)
farsun = sunlight(z, z, cell, 9000, 8)
farsky = skyview(z, z, cell, (40, 90, 200, 450, 1000, 2200, 5000))
# Local contrast keeps gullies, avalanche paths and glades from the photograph.
detail = np.log(grey + 200)
detail = np.clip(detail - nd.gaussian_filter(detail, 9), -0.9, 0.9)
grain = noise(N, 2, 3)
trees = np.clip(trees - detail * 0.34 + grain * 0.12 * trees, 0, 1)
steep = np.sqrt(1 / up ** 2 - 1) / RELIEF
crag = ramp(0.78, 1.25, steep + grain * 0.35 - detail * 0.35) * ramp(1350, 1800, far) * 0.72
frost = 0.02 + 0.30 * ramp(1400, 2050, far)
canopy = PINE * (1 - frost[..., None]) + SNOW * frost[..., None] * 0.8
ground = mix(SNOW * (1 + 0.10 * detail[..., None]), ROCK, crag[..., None])
water = ramp(0.16, 0.02, grey / 9000) * (nir < green * 0.85) * (steep < 0.06) * (far < 600)
water = nd.gaussian_filter(water.astype('f4'), 0.8)
lit = shade(ground, facing, farsun, farsky)
woods = shade(canopy, facing * 0.62 + 0.20, farsun * 0.86, farsky * 0.72) * NEEDLE_LIGHT
light = mix(lit, woods * (1 + grain[..., None] * 0.5), trees[..., None])
light = mix(light, np.array([0.035, 0.075, 0.105]), water[..., None])
develop(light, out / 'selkirks.avif', 50)
region_image = light
print('region done')

# The resort at two metres. Snow smooths over stumps and gullies that a summer
# lidar flight sees, while cliffs keep their edges.
N = 4096
cell = (WIDTH / N, DEPTH / N)
def window(data, size=N):
    n = data.shape[0]
    at = (0.4 + (np.arange(size) + 0.5) / size / EXTENT) * n - 0.5
    return nd.map_coordinates(data, np.meshgrid(at, at, indexing='ij'), order=1, mode='nearest')

wide = window(far)
bare, top = read('near-dtm'), read('near-dsm')
valid = nd.binary_erosion((bare > 400) & (top > 400), iterations=3)
bare = np.where(valid, bare, wide)
canopy_h = np.where(valid, np.clip(top - bare, 0, 48), 0)
# Roofs and bridges are flat on top, unlike any crown.
gy, gx = np.gradient(canopy_h)
flat = (np.hypot(gx, gy) < 0.7) & (canopy_h > 2.5) & (bare < 900)
roof = nd.binary_dilation(nd.binary_opening(flat, iterations=3), iterations=4) & (canopy_h > 2)
snowpack = nd.gaussian_filter(bare, 2.6)
rough = nd.gaussian_filter(bare, 1.0)
ns, us = normals(snowpack * RELIEF, cell)
nr, ur = normals(rough * RELIEF, cell)
steep = np.sqrt(1 / ur ** 2 - 1) / RELIEF
grain, speck = noise(N, 6, 5), noise(N, 2, 6)
crag = ramp(0.95, 1.5, steep + grain * 0.42 + speck * 0.2) * ramp(1500, 1800, bare) * (canopy_h < 4)
surface = (bare + canopy_h) * RELIEF
base = bare * RELIEF
ridge = window(farsun)
sun = sunlight(surface, surface, cell, 3600, 0.9) * mix(1, ridge, 0.25)
sky = skyview(surface, surface, cell, (4, 8, 14, 24, 45, 90, 180, 400, 900, 2000))
print('light done')

frost = 0.02 + 0.62 * ramp(1400, 2050, bare)
# Crown shading from the lidar surface itself, softened to a needle volume.
nc, uc = normals(nd.gaussian_filter(surface, 0.7), cell)
frost = np.clip(frost * (0.7 + 0.6 * uc) + speck * 0.12 * (0.3 + frost), 0, 1)
crowns = PINE * (1 - frost[..., None]) + SNOW * 0.86 * frost[..., None]
crown = ramp(1.2, 4.0, canopy_h) * ~roof
ground = mix(SNOW, ROCK * (1 + speck[..., None]), crag[..., None])
facing = mix(ns, nr, np.maximum(crag, 0.35))
floor = shade(ground, facing, sun, sky)
woods = shade(crowns, np.clip(nc * 0.66 + 0.06, 0, 1), sun, sky * 0.9) * NEEDLE_LIGHT
light = mix(floor, woods, crown[..., None])
# Hand over to the regional tile inside the seam that the renderer blends.
def upscale(rgb):
    return np.dstack([window(rgb[..., k]) for k in range(3)])
u = (np.arange(N) + 0.5) / N
edge = np.minimum.outer(np.minimum(u, 1 - u), np.minimum(u, 1 - u))
light = mix(upscale(region_image), light, (ramp(0, 0.02, edge) * nd.gaussian_filter(valid.astype('f4'), 6))[..., None])
image = develop(light, out / 'mackenzie.avif', 45)
print('resort done')

# One conifer per cell at the tallest crown inside it. Three planes: position in
# the cell, height, and how much sun reaches the crown. Zero height is a gap.
smooth = nd.gaussian_filter(canopy_h, 0.6)
smooth[roof | ~valid] = 0
sun_at = sunlight(surface, base + canopy_h * RELIEF * 0.62, cell, 3600, 1.5)


def plant(cells, name):
    n = 6 * 682 if cells == 682 else N
    k = n // cells
    h = smooth[:n, :n].reshape(cells, k, cells, k).swapaxes(1, 2).reshape(cells, cells, -1)
    pick = h.argmax(2)
    tall = np.take_along_axis(h, pick[..., None], 2)[..., 0]
    s = sun_at[:n, :n].reshape(cells, k, cells, k).swapaxes(1, 2).reshape(cells, cells, -1)
    lit = np.take_along_axis(s, pick[..., None], 2)[..., 0]
    row, col = pick // k, pick % k
    size = np.where(tall > 3.2, np.clip(np.round(tall / 1.5), 2, 31), 0).astype('u1')
    live = size > 0
    place = np.where(live, (row * 8 // k) * 8 + col * 8 // k, 0).astype('u1')
    level = np.where(live, np.round(lit * 3), 0).astype('u1')
    if name.endswith('lite.bin'):
        # Phones hash a position instead, for one byte per tree.
        data = (size // 2 * 4 + level).astype('u1').tobytes()
    else:
        data = place.tobytes() + (size * 4 + level).astype('u1').tobytes()
    packed = gzip.compress(data, 9, mtime=0)
    (out / name).write_bytes(packed)
    print(name, int(live.sum()), 'trees', len(packed) // 1024, 'KB')


plant(682, 'forest.bin')
plant(256, 'forest-lite.bin')
for f in ('mackenzie.avif', 'selkirks.avif'):
    print(f, (out / f).stat().st_size // 1024, 'KB')
