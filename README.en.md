# AI Valley / 栖谷

[中文](README.md)

A valley that grows through its residents' autonomous lives. Through ValleySpirit, the valley's god, an authorized player will be able to converse with the world and intervene in it without taking over residents' choices, consent or actions. The delivery target is **Godot 3D in the browser**, with a painterly visual style. Native desktop game delivery and mobile support are not targets. Godot is a developer/export tool, not a player installation requirement.

## Current engineering MVP

The source preview has four residents in a painterly valley with viewable interiors. The Node backend executes actions and saves the world. The browser currently provides a read-only view. Local development offers temporary and persistent rules-driven demos; the latter provides a weather archive and offline-reviewed almanac. The old topic-selection and native fruit-transfer experiments do not constitute ordinary gameplay. ValleySpirit has no player chat or ordinary world-intervention interface, and live ValleySpirit and seasonal model calls remain disabled. Historical evidence of resident-model operation does not establish deployment of these newer features. [Current progress and historical evidence](docs/godot-migration.md#当前源码进度与历史证据)

## Next: ValleySpirit

ValleySpirit is a god within the game, connecting the authorized player and the world. Its intervention may span the game's environment, resources, landscape, buildings, ecology, residents' physical state and circumstances, events and rules; miracles must be recorded as such, not misattributed to residents or natural processes. Residents still make their own choices and decide how to respond.

Three separately usable increments are planned: S1 conversation against an existing ordinary save; S2 actual weather and resource interventions in that world; S3 expanded domain abilities and authorized autonomous guardianship. Reuse the ordinary simulation engine, persistence and model-account boundaries without requiring separate save enrollment or individual signed approvals for gameplay. Existing live-service authorization and safety restrictions still apply. [ValleySpirit specification](docs/world-upgrade/GUARDIAN.md) · [Delivery roadmap](docs/godot-migration.md#谷灵纵向交付路线)

## Local developer demo

Building requires Node.js **22.13+**, Godot **4.6.3 stable** on PATH and matching official Web export templates.

```sh
npm ci
npm run build:godot:web
npm run demo:godot:web
```

Open <http://127.0.0.1:3414> in a browser on the computer running the local service. The page connects automatically and offers a reconnect button. The browser needs WebAssembly and WebGL 2. See [Web MVP instructions](docs/godot-web-mvp.md).

`npm run dev`, `npm run dev:web` and `npm run demo:godot:web` start the same rules Web service; do not run them together. `npm run build` only checks TypeScript and compiles the backend; `npm start` runs that compiled service. Web assets still require the separate `npm run build:godot:web` command. None of these commands starts the persistent model service.

## Current acceptance policy (2026-11-19)

Development covers implementation, local unit tests, quick functional smoke checks and a test-ready handoff. Detailed browser validation, extended runs and QA belong to the test team/user and are not a development handoff gate; the former mandatory 30-minute run is retired. Real-model tests remain prohibited. Do not commit test files or temporary verification artifacts, and do not alter historical tests without authorization. Record actual coverage, failures and unverified items separately. [Contributing](CONTRIBUTING.md)

## Operations and verification

The persistent service uses SQLite on a local Linux filesystem. [Runtime and model configuration](docs/configuration.md) · [Deployment, backups and rollback](docs/deployment.md) · [Build, browser and rule-run records](docs/godot-web-mvp.md)

## Development

See [contributing](CONTRIBUTING.md), [architecture](docs/architecture.md), [art credits](docs/art.md), [incremental roadmap](docs/godot-migration.md) and [design references](docs/design/README.md).

Deliver a small viable loop first, with visuals, UI and interaction developed alongside each feature, then expand mechanics and the map in verified increments. Retained concept images are references, not a requirement to reproduce the former 2D/2.5D design. Keep implementation, bounded rule verification, review and documentation aligned; distinguish local commits from verified remote sync.

Never commit secrets, real saves, logs, caches or export output. Original source is [MIT](LICENSE); bundled third-party assets retain their own licenses.
