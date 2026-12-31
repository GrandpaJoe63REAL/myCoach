import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// The build is one self-contained index.html, so it can be opened by double-clicking it.
export default defineConfig({
  base: './',
  plugins: [react(), viteSingleFile()],
});
