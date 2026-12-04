import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import path from "node:path";
import {hashedDir} from "./vite-plugin-hashed-dir";
import pluginGitRev from './vite-plugin-git-rev';
import visualizer from 'rollup-plugin-visualizer';

const output = {
  entryFileNames: "assets/[name]_[hash:16].js",
  chunkFileNames: "assets/[name]_[hash:16].js",
  assetFileNames: "assets/[name]_[hash:16][extname]",
  codeSplitting: {
    groups: [
      {
        test: "node_modules/mqtt/",
        name: 'mqtt',
      },
      {
        test: "src/frontend/App/Logo/",
        name: 'logo',
      },
      {
        test: "node_modules/react-dom/",
        name: 'react-dom',
      },
      {
        test: "node_modules/web-tree-sitter/",
        name: 'web-tree-sitter',
      },
      {
        test: "node_modules/@mui/",
        name: '@mui',
      },
      // // CBOR could be split off, but it is tiny (28 KB)
      // // {
      // //   test: "node_modules/cbor-x/",
      // //   name: 'cbor-x',
      // // },
      // // Immutable is also tiny (64 KB)
      // // {
      // //   test: "node_modules/immutable/",
      // //   name: 'immutable',
      // // },
      {
        test: "node_modules/",
        name: 'node_modules',
      },
    ]
  }
}

export default defineConfig(({mode}) => {
  const extraAlias: {} = mode === "profiling" ? {
    'react-dom/client': 'react-dom/profiling'
  } : {};
  return {
    root: "src/frontend",
    plugins: [
      hashedDir(),
      react(),
      pluginGitRev(),
      visualizer({
        filename: "bundle-analysis.html",
        gzipSize: true,
        
      }),
    ],
    resolve: {
      alias: {
        "@": path.resolve(import.meta.dirname, "src"),
        ...extraAlias,
      },
    },
    assetsInclude: ["**/*.zip"],
    worker: {
      format: 'es',
      plugins: () => [hashedDir()],
      rolldownOptions: {
        output,
      }
    },
    publicDir: "public",
    build: {
      // sourcemap: true,
      outDir: path.resolve(import.meta.dirname, "dist"),
      rollupOptions: {
        input: ["index.html", "404.html", "tags/latest.html"],
        output,
      },
    },
  }
});
