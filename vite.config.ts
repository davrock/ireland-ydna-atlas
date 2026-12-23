import { defineConfig } from 'vite';
import { splitData } from './scripts/split_data';

export default defineConfig({
  base: './',
  plugins: [splitData('ireland-ydna-atlas', ['lookup', 'ancient'])],
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
  },
});
