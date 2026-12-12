# Design sources

`og-card.html` is the 1200×630 link-preview card. It is not served; `public/og.png` is the rendered copy. After editing it, re-render with Chrome:

```bash
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 --window-size=1200,630 --virtual-time-budget=8000 --screenshot="$PWD/public/og.png" "file://$PWD/design/og-card.html"
```

The three Mount Mackenzie PNGs are 2400 × 1260 social cards rendered from the
WebGL scenes with the dashboard controls hidden. The comparison cards show
the default views from commit `1097601` (left) and the satellite rebuild (right).
The flyover card shows the Snorkel Glades and Powder Assault highlights at
22.5% and 49.8% of the tour. The original scene used Mapzen elevations.
For satellite, lidar and OpenStreetMap attribution see the
[terrain notes](../scripts/terrain/README.md).
