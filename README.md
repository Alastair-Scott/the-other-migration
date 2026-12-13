# The Other Migration

Follow the drifting seeds through five landscapes inspired by the Serengeti. Walk through the arches to travel deeper, or leave the trail and record what you find.

[Play in your browser](https://alastair-scott.github.io/the-other-migration/)

## Playing

Use WASD to walk, Shift to run and the mouse to look around. Press J for the field journal and Escape to pause. On touchscreens, walk with your left thumb and drag on the right to look.

The game tries WebGPU first and falls back to WebGL 2. The settings menu includes graphics presets, audio controls and a benchmark.

## Development

Use Node.js 24 and pnpm 11.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Run `pnpm test` for the gameplay tests. Run `pnpm build` to type-check and build the static site in `dist/`. Use `pnpm exec vite preview` to try that build locally.

## Publishing

Pushing to `main` runs the tests and production build in GitHub Actions. After both pass, GitHub Pages publishes the contents of `dist/`. You can also [run the workflow manually](https://github.com/Alastair-Scott/the-other-migration/actions/workflows/pages.yml).

## Credits

See the [wildlife](public/wildlife/credits.txt), [field scans](public/scans/credits.txt), [trees](public/trees/credits.txt) and [materials](public/materials/credits.txt) credits for authors, adaptations and licences.
