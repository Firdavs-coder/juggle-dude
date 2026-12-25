# Juggle Dude

A website for editing football juggling videos. Upload a clip and it finds the ball in every frame, so you can swap the ball, add effects, count your touches and export a finished MP4.

Everything runs in the browser. Your video is never uploaded to a server.

![Home page](docs/home.webp)
![Editor](docs/editor.webp)

## What it does

- **19 balls.** Each one is a 3D sphere with seams. It copies the spin and light of the ball in your video.
- **16 effects** that follow the ball and burst on every touch.
- **12 touch counters.** Touches are found automatically, and you can add or remove them on the timeline.
- **Sound** for touches, effects and milestones.
- **Export** to MP4 in the original shape, 9:16, 4:5, 1:1 or 16:9.

## Run it

There is no build step. Serve the folder with any web server:

```sh
python3 -m http.server 8000
```

Then open <http://localhost:8000>. Opening `index.html` directly from disk won't work, because the ball detector needs a web server.

Use a recent version of Chrome, Edge or Safari.

## How it works

| File | Job |
| --- | --- |
| `detect.worker.js` | Runs the YOLOX-nano ball detector and fits an exact circle to the ball |
| `track.js` | Joins the finds into one path, finds captions and counts touches |
| `spin.js` | Measures how the ball spins and where the light comes from |
| `ball.js` | Draws the 3D balls |
| `fx.js`, `counters.js`, `sound.js` | Effects, counters and sound |
| `render.js` | Draws each frame, for both the preview and the export |
| `editor.js`, `export.js`, `home.js` | The editor, the MP4 export and the home page |
| `tools/skins.py` | Paints the ball surfaces in `a/skin_*.webp` (needs NumPy and Pillow) |

## Limits

- Up to 60 seconds per edit.
- The new ball is drawn over a foot or leg that passes in front of it.
- Not yet tested on a real iPhone.

## Third-party code

See [lib/NOTICE.txt](lib/NOTICE.txt).
