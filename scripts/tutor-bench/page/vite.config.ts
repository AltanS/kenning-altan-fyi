/** The bench page, built apart from the app. device.ts gives the output folder. */
import { join } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  root: import.meta.dirname,
  define: { __KENNING_AI_GATES__: JSON.stringify('') },
  resolve: { alias: [{ find: /^#app\//, replacement: `${join(import.meta.dirname, '../../../app')}/` }] },
  build: { emptyOutDir: true, target: 'es2022' },
});
