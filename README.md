# LazyRiverSim

A tropical lazy river browser and WebXR experience using Three.js.

## Dev tools

Run the dev server (Node 18+, no dependencies to install):

```sh
npm run dev
```

Then open these in separate windows (default port 8080, override with `PORT`):

- Sim: `http://127.0.0.1:8080/`
- Asset importer: `http://127.0.0.1:8080/tools/importer.html`. Previews a GLB, a zip, or an `.mjs` file and writes a GLB to `assets/resort/<name>.glb`. A zip can hold a GLB, or a `.gltf` with its `.bin` and textures. An `.mjs` file must export `build()` (or a default function) that returns a Three.js `Object3D`; it runs in the browser page, so only import modules you trust. It does not wire the model into `main.js`.
- Map viewer: `http://127.0.0.1:8080/tools/map.html`. A true top-down orthographic view of the full 3D scene: the map embeds the sim at `?top`, which renders the same scene with an orthographic camera straight overhead. The map's pan and zoom drive that camera, and the flat overlays (zones, rock clearance, grid, placements) draw on top. Uncheck "3D scene (top view)" for the flat 2D map. The "Scene assets" panel places any `assets/resort/*.glb` on the river (click the map, set height and rotation, then Save). Each placement is outlined at its real footprint for the chosen height, the same scale the sim uses.

Placements are saved to `scene-layout.json` at the repo root. The sim reads that file at startup and instances each entry with the same placement math as the map. A missing file means no extra placements.

## Hand tracking and balls

About 100 balls float on the river and drift with the current. Pinch over a ball to pick it up. It stays in your hand while the pinch is held. Opening the pinch throws it with your hand's speed at release (capped at 12 m/s). The release counts only once the hand has been open or missing for 0.3 s, so a single missed detection doesn't drop the ball, and a hand lost mid-flick throws with its last movement. A sideways flick is given a 45° lob so the ball arcs even from water level, and a thrown ball can't touch down for 0.3 s before gravity brings it back to the water.

- VR: WebXR hand tracking is requested with the VR button. Pinch the index tip and thumb tip near a ball, hold, then open to throw.
- Desktop: click "Enable webcam hands" in Settings. The browser asks for camera access, and MediaPipe Hand Landmarker loads from a CDN (the first start takes a few seconds). A ring follows your hand on screen and turns green while pinching. Pinch while the ring is over a ball to take it, and it follows the ring until you open your hand. Detection runs in a web worker at about 5 Hz with one hand to keep the sim responsive, so the hold and throw follow your hand in steps (the preview is mirrored). Hand pinch is detected by thumb-to-index distance.

Balls within about 1.4 m in front of the camera are below the view, so the cursor can't reach them on desktop. A ball thrown out of the channel lands on the bank and stays there until you pick it up again.

The tool pages need the dev server. GitHub Pages serves the static files only, so the importer's upload won't work there.
