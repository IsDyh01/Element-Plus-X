import { resolve } from 'node:path';
import dts from 'vite-plugin-dts';

export default dts({
  outDir: 'dist',
  tsconfigPath: resolve(__dirname, '../../tsconfig.app.json'),
  copyDtsFiles: true,
  exclude: ['vite-env.d.ts']
});
