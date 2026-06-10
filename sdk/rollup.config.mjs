import typescript from '@rollup/plugin-typescript';
import resolve from '@rollup/plugin-node-resolve';
import terser from '@rollup/plugin-terser';

export default {
  input: 'src/index.ts',
  output: [
    {
      file: 'dist/monitor.esm.js',
      format: 'esm',
      sourcemap: true,
    },
    {
      file: 'dist/monitor.umd.js',
      format: 'umd',
      name: 'Monitor',
      sourcemap: true,
    },
    {
      file: 'dist/monitor.umd.min.js',
      format: 'umd',
      name: 'Monitor',
      sourcemap: true,
      plugins: [terser()],
    },
  ],
  plugins: [
    resolve(),
    typescript({ tsconfig: './tsconfig.json' }),
  ],
};
