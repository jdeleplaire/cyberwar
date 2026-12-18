import { defineConfig } from 'vite';

// base './' : chemins relatifs, le site fonctionne dans un sous-dossier GitHub Pages.
export default defineConfig({
  base: './',
  build: { target: 'es2022', outDir: 'dist' },
});
