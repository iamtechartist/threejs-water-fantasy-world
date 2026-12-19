# The Sea Line: three.js water and 3D world

An open source three.js demo of real-time water in WebGL, with reflections, caustics, shadows and a moving wake, all written in GLSL. The water sits in an interactive 3D fantasy world you can explore in the browser: a tram line over a shallow sea at dusk, under a ringed planet.

## [See it live in your browser →](https://iamtechartist.com/threejs-water-fantasy-world/)

Nothing to install. Open the link and press Enter. It opens on a tour that follows the tram round the line; pick another view at any time.

[![A cream and green tram crossing a shallow glowing sea at dusk, with a ringed planet and jellyfish of light in the sky. Click to see it live.](docs/preview.jpg)](https://iamtechartist.com/threejs-water-fantasy-world/)

MIT License · by [Techartist](https://iamtechartist.com/)

## How the water works

It is in `src/sea.js` and `src/waves.js`.

1. **Waves.** A sum of sine waves on an 8 m tile that repeats without a seam. Each wave travels at the speed real water gives it for its length and depth (ω² = gk·tanh(kd)), so long ripples overtake short ones. Long and short waves are kept in separate channels: the long ones bend light onto the sand, the short ones make the glitter.
2. **Caustics.** The same long waves are used as a lens. A grid of light is pushed through them onto the sand, and where it bunches up the sand gets brighter. The net of light on the floor always matches the ripples above it.
3. **The sand.** The floor does its own lighting: the key light dimmed by depth (red goes first), sand ripples, the caustics, and pools of light under lamps and around anything that glows.
4. **Shadows.** Whatever stands in the water or floats on it is drawn from the light's side into a small sheet that follows the camera. The shadow falls on the sand, not on the surface.
5. **Reflections.** The scene is drawn a second time from a camera mirrored in the water, then read back through the surface's slopes.
6. **Wake and spray.** The surface's own shader draws the wake: broken white water along each rail, bubbles behind the tail, and bow lines whose angle follows the tram's speed against the speed of a wave. Drops leave the wheels with a speed of their own, then fall under gravity and drag, worked out in the vertex shader.

## What else is in it

- **The lighthouse beam** (`src/beam.js`): not a cone. Each pixel adds up the lit haze along its line of sight, and the beam lights the water, the sand and the tram as it passes.
- **Sea life** (`src/jelly.js`, `src/life.js`, `src/whale.js`): jellyfish, schools of small fish, mantas, and a whale that dives under the viaduct. Most of them move in the vertex shader.
- **The tram** (`src/train.js`, `src/cabin.js`): two saloon cars that follow the track on their bogies, with a full interior and baked lamp light. `art/tram.py` builds the car from numbers in Blender.
- **Sound** (`src/sound.js`): the sea, the motor, the wheels and the chimes are synthesized with Web Audio. Two short recordings call out the stops.
- **Speed**: distant models switch to simpler versions made when the page loads, and the resolution adjusts itself to the computer.

## Run it

```
npm install
npm run dev
npm run build      # static files in dist/
```

It needs Node 20.19 or newer. It uses three.js 0.187 and Vite, and nothing else. It runs on WebGL 2.

Controls:

- Drag to look around, scroll or pinch to zoom.
- `1` to `5`: Halt, Ride inside, Follow, Viaduct, Lighthouse.
- Ride inside has four seats. Follow has five fixed cameras and the Tour, which picks its own shots. The page opens on the Tour.

## Rebuilding the tram

```
cd art && npm install && cd ..
blender -b --factory-startup --python art/tram.py -- --bake
```

This writes `public/models/car.glb`, `car_lm.webp` (the saloon's baked light) and `car.json`. It needs Blender 5.3, Node, and ffmpeg for the WebP.

## License

MIT, see [LICENSE](LICENSE). It covers the code, the 3D models and the sound: use them, change them and ship them, in personal or commercial work. Keep the license file with any copy you pass on.

The Techartist name and logo (the loading screen in `index.html` and the icons in `public/`) are not part of the license. Put your own in before you publish something built on this.
