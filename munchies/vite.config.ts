import { defineConfig } from "vite";

// Builds Munchies into dist/, which the publish workflow copies to the site's /munchies/ folder.
export default defineConfig({
  base: "./",            // relative links, so the game works under /QSEW-BTC-Tracker/munchies/
  build: {
    outDir: "dist",
    emptyOutDir: true,
    assetsInlineLimit: 0, // keep the logo as its own file
    sourcemap: false,
    target: "es2022",
    chunkSizeWarningLimit: 1700, // Phaser itself is about 1.5 MB (about 420 KB once compressed for download); that is expected
  },
});
