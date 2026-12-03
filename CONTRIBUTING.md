# Contributing

Use the [README](README.md) to run the game. Simulation rules live in `src/world/`, shared contracts in `src/shared/`, HTTP and persistence in `src/server/`, and the observer client in `godot-client/`.

```sh
npm ci
npm run build
npm run atlas -- --check
npm run check:godot
```

Run `npm run build:godot:web` and open a local rules world for client changes. Verify save changes with a fresh world and an isolated copy of a compatible save. Preserve resident autonomy and server authority.

Describe the change, reproduction steps, and checks in the pull request. Use English for documentation and preserve literal in-game labels in code spans when needed. Keep credentials, private endpoints, real saves, logs, and temporary test files out of contributions. See [operations](docs/operations.md) for source releases and [Security](SECURITY.md) for private reports.
