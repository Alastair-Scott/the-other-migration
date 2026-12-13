import { defineConfig } from 'vite'

// Keep both renderers usable when the game is hosted in a subdirectory.
export default defineConfig({ base: './', build: { target: ['es2022', 'safari15.4'] } })
