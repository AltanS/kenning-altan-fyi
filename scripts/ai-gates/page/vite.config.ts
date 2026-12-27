/** The page of the device run, built apart from the app. run.ts gives the output folder. */
import { join } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  root: import.meta.dirname,
  resolve: { alias: [{ find: /^#app\//, replacement: `${join(import.meta.dirname, '../../../app')}/` }] },
  build: { emptyOutDir: true, target: 'es2022' },
});
