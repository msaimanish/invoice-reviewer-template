import { cp, mkdir, rm } from 'node:fs/promises';

await rm('dist', { recursive: true, force: true });
await mkdir('dist/vendor', { recursive: true });
await Promise.all([
  cp('src', 'dist', { recursive: true }),
  cp('lib', 'dist/lib', { recursive: true }),
  cp('fixtures/demo', 'dist/samples', { recursive: true }),
  cp('node_modules/pdfjs-dist/build/pdf.mjs', 'dist/vendor/pdf.mjs'),
  cp('node_modules/pdfjs-dist/build/pdf.worker.mjs', 'dist/vendor/pdf.worker.mjs'),
  cp('node_modules/pdfjs-dist/standard_fonts', 'dist/vendor/standard_fonts', { recursive: true }),
  cp('node_modules/pdfjs-dist/cmaps', 'dist/vendor/cmaps', { recursive: true }),
  cp('node_modules/pdfjs-dist/LICENSE', 'dist/vendor/PDFJS-LICENSE')
]);
