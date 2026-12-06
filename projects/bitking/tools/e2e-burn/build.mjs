// Bundle the exact library versions the game loads from esm.sh, so the test runs offline.
import { build } from 'esbuild';
import fs from 'node:fs';
fs.mkdirSync('dist', { recursive: true });
const common = { bundle: true, format: 'esm', platform: 'browser', logLevel: 'warning', define: { global: 'globalThis' } };
await build({ ...common, stdin: { contents: "export * from '@solana/web3.js';", resolveDir: '.' }, outfile: 'dist/web3.js' });
await build({ ...common, stdin: { contents: "export * from '@solana/spl-token';", resolveDir: '.' }, outfile: 'dist/spl-token.js', external: ['@solana/web3.js'] });
await build({ ...common, stdin: { contents: "export { Buffer } from 'buffer';", resolveDir: '.' }, outfile: 'dist/buffer.js' });
// spl-token must share the page's web3.js instance: point its import at the same esm.sh URL the game uses.
const spl = fs.readFileSync('dist/spl-token.js', 'utf8').replaceAll('from "@solana/web3.js"', 'from "https://esm.sh/@solana/web3.js@1.98.0"');
fs.writeFileSync('dist/spl-token.js', spl);
console.log('bundles written to dist/');
