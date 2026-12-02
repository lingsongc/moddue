# Moddue

React + TypeScript browser UI using Vite and React Aria Components. The current shell has mobile bottom navigation, a desktop sidebar, a component preview on Home and a draft-only Add task form. Task saving is not implemented yet.

## Development

Use Node.js 24 LTS and npm.

```sh
npm ci
npm run dev
```

Open the URL printed by Vite. Add task opens a page on mobile and a dialog on desktop.

## Icons

Use Keyline Icons through the shared `src/components/Icon.tsx` wrapper. Personalised SVGs in `public/icons` replace the pack's Home, Calendar, Notes and More apps icons, in outlined and filled forms. See [icon usage](docs/DESIGN.md#icons).

## Validation

```sh
npm run typecheck
npm run build
```

No test script is configured yet.

## Documentation

- [Product](docs/PRODUCT.md): features and workflows
- [Design](docs/DESIGN.md): visual and interaction specifications
- [Architecture decision log](docs/ADL.md): technical decisions and their reasons
- [Storage schemas](docs/schemas/README.md)
- [Class diagrams](docs/diagrams/README.md)
