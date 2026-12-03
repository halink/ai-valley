# AI Valley

A 3D settlement simulation where nine residents build a life among the Suzhou-inspired courtyards and waterways of Xilan Valley.

![Gameplay screenshot of Xilan Valley's connected courtyard, covered walkways, and riverside settlement](screenshot.png)

Follow residents, read their journals, and see relationships change as they make their own decisions. Ask the Valley Spirit about the world or, with permission, change its weather and supplies.

## Play locally

Install Node.js 22.13+ and [Godot 4.6.3 with its Web export templates](https://godotengine.org/download/archive/4.6.3-stable/). Set `GODOT_BIN` if the editor is outside `PATH`.

```sh
npm ci
npm run build:godot:web
npm run dev:frontier
```

Open [the game](http://127.0.0.1:3418/) in a desktop browser with WebGL 2. The local rules need no model account. New worlds are saved to `runtime/frontier-garden/world.sqlite`. For a four-resident in-memory demo, run `npm run demo:godot:web` and open [the demo](http://127.0.0.1:3414/).

Use the bottom bar to find residents and places, read journals, and inspect relationships. The atlas is in settings. Use WASD to pan and the mouse wheel to zoom. The in-game interface is in Chinese.

[Contributing](CONTRIBUTING.md) · [Operations and source releases](docs/operations.md) · [Security](SECURITY.md)

Code and original game assets use the [MIT License](LICENSE). Bundled [fonts](godot-client/art/fonts/README.md) use the SIL Open Font License.
