export default {
  ssr: { noExternal: true, external: ['sharp', 'block-model-renderer'] },
  build: {
    ssr: true,
    target: 'node24',
    outDir: 'build/icon-generator',
    emptyOutDir: true,
    rolldownOptions: {
      input: 'packages/textures/export-cli.ts',
      external: ['sharp', 'block-model-renderer'],
      output: {
        entryFileNames: 'export.mjs',
        chunkFileNames: 'assets/[name]-[hash].mjs',
      },
    },
  },
};
