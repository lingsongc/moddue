# Moddue

React + TypeScript browser UI using Vite and React Aria Components. The current shell has mobile bottom navigation, a desktop sidebar and a draft-only Add task form. Task saving is unavailable in this checkout.

## Development

Use Node.js 24 LTS and npm.

```sh
npm ci
npm run dev
```

Open the URL printed by Vite. Add task opens a page on mobile and a dialog on desktop.

## Validation

```sh
npm run typecheck
npm run build
```

No test script is configured in this checkout.

## Documentation

- [Architecture and decision log](docs/ADL.md)
- [Storage schema index](docs/schemas/README.md)
- [Class diagrams](docs/diagrams/README.md)
- [Comment and documentation audit](docs/comment-audit.md)
