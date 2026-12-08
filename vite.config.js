import { defineConfig } from 'vite';

// Relative asset URLs keep one build working from the site root, from a GitHub
// Pages project path (/voxel-game/) and from a dev preview alike.
export default defineConfig({
  base: './',
});
