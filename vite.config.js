import { defineConfig } from 'vite';

// The game's HTML lives in app/ so the repository root can hold the built site:
// GitHub Pages runs Jekyll over this branch, which copies index.html and
// assets/ straight through. Relative asset URLs keep one build working from a
// project path (/voxel-game/) as well as from the site root.
export default defineConfig({
  root: 'app',
  base: './',
  build: {
    outDir: '../',
    emptyOutDir: false,
  },
  server: {
    fs: {
      // app/ imports the sources in ../src.
      allow: ['..'],
    },
  },
});
