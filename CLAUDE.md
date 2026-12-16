# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

Yarn 4, pinned in `package.json` and run through Corepack: run `corepack enable` once, then `yarn install`. Use Node.js 24 (what CI runs). Node.js 25 and later no longer bundle Corepack; there, install it first with `npm install -g corepack`.

```bash
# Install dependencies
yarn install

# Run tests with coverage
yarn test

# Run tests in watch mode
yarn unit

# Lint (oxlint)
yarn lint

# Type check only (tsc --noEmit)
yarn typecheck

# Build (Babel transpile of lib/ to build/, plus .d.ts via tsc)
yarn build

# Run dev server with examples
yarn dev

# Build examples for production
yarn build-example
```

Run a single test file:
```bash
npx jest __tests__/Resizable.test.tsx
```

Run tests matching a pattern:
```bash
npx jest --testNamePattern="snapshot"
```

## Architecture (v5)

Depends only on `react-draggable@^5.0.0` (`prop-types` and `lib/utils.ts` removed in v5).

### Core Components (`lib/`, TypeScript)

- **Resizable.tsx** - Exports `ResizableBase` (shared base class) and `Resizable` (stateless component). Wraps a child element with `<DraggableCore>` resize handles, computes size changes from drag deltas, applies constraints, and invokes callbacks. Parent sets `width`/`height` props from callback data.

- **ResizableBox.tsx** - Extends `ResizableBase` directly (single Fiber, no wrapper `<Resizable>`). Paints `style.width` and `style.height` directly onto the DOM node during resize and commits React state once on `onResizeStop`.

- **propTypes.ts** - TypeScript types and defaults (`ResizeHandleAxis`, `ResizeCallbackData`, `Props`, `ResizableBoxProps`, `resizableDefaultProps`). No runtime `PropTypes`.

### Key Implementation Details

- Resize handles are rendered as `<DraggableCore>` wrappers around handle elements with cached per-axis handlers
- Handle positions: `'s'`, `'w'`, `'e'`, `'n'`, `'sw'`, `'nw'`, `'se'`, `'ne'`
- `runConstraints()` applies min/max constraints and aspect-ratio locking (preserving ratio when independent min/max constraints bind one axis)
- `getBoundingClientRect()` is skipped on `se`, `s`, and `e` handles; `lastHandleRect` compensates for element repositioning only during north/west drags
- `transformScale` prop adjusts deltas when parent has CSS transform scaling
- **Delta base is `lastSize`, not `props.width/height`** (see PR #255). Between consecutive `onResize` calls, the parent may not have re-rendered yet, so `this.props.width` is stale. The component accumulates from `lastSize` to avoid drift. Consequence: `dimensionsChanged` must also be compared against the base (`baseWidth`/`baseHeight`), not props, otherwise zero-delta calls fire spurious callbacks.

### Build Output

`yarn build` transpiles `lib/*.{ts,tsx}` to `build/` with Babel and emits `.d.ts` files with `tsc --project tsconfig.build.json`. The build-artifact suite in `__tests__/integration/end-to-end.test.tsx` only runs when `build/` exists, so build before `yarn test` (CI does).

## Testing

Tests use Jest with `@testing-library/react` (jsdom). Test files are in `__tests__/` (`Resizable.test.tsx`, `ResizableBox.test.tsx`, `ssr.test.ts`, `integration/`). Snapshot tests verify render output; unit tests verify resize behavior, constraint handling, and callback data; the integration tests drive real DOM events through `react-draggable`.
