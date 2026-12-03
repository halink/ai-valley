# Operations

## Run and save

Use the [README](../README.md) for the nine-resident rules world. Use `VALLEY_FRONTIER_RULES_DB` for a separate SQLite save and `VALLEY_FRONTIER_PORT` for a different local port. After `npm run build`, `npm run start:frontier` runs the compiled backend.

Build the backend and Web export together for a release. Keep the Web export and its generated verification manifest together. For remote access, run the backend on loopback behind a same-origin HTTPS reverse proxy. Forward only the game assets and API routes required by the deployment.

Stop the running process cleanly and back up the full save directory before upgrades. A live SQLite database may have unwritten data in its WAL. Restore compatible code, Web assets, and the matching backup if you need to roll back.

## Optional model service

Use the dedicated model entry point on a Linux host with a local filesystem for the save lock. Configure an authorized provider and model using [the environment template](../.env.example). Keep credentials in a private file with restrictive permissions.

```sh
npm run build
npm run build:godot:web
node --env-file=.env build/server/frontier-model-main.js
```

The nine-resident model service defaults to port `3419` and `runtime/frontier-garden-model/world.sqlite`. Override them with `VALLEY_FRONTIER_MODEL_PORT` and `VALLEY_FRONTIER_MODEL_DB`. Existing process environment variables override values in the environment file. Setting `VALLEY_SELF_HOSTED=disabled` pauses the model-driven simulation and disables model dispatch.

Configure a separate `VALLEY_SPIRIT_ACCESS_TOKEN` for remote dialogue and world interventions. Add `VALLEY_SPIRIT_MODEL_ENABLED=yes` only when the provider and its use for dialogue are authorized. Keep the authorization header out of proxy logs.

## Package the source

From a Git checkout, run:

```sh
npm run pack:source
(cd output/open-source && shasum -a 256 -c ai-valley-source.tar.gz.sha256)
```

The archive includes eligible source files from the working tree. Review the archive before sharing. Keep Git metadata, credentials, local saves, logs, and built assets private. Include the project's [MIT License](../LICENSE) and the [bundled font notices](../godot-client/art/fonts/README.md).
