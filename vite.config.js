import { existsSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const musicDirectory = fileURLToPath(new URL("./public/sounds/music/", import.meta.url));
export function getMusicFiles(directory) {
  return existsSync(directory)
    ? readdirSync(directory, { withFileTypes: true })
      .filter((entry) => entry.isFile() && /\.(mp3|ogg|wav|m4a|aac|flac|webm)$/i.test(entry.name))
      .map((entry) => entry.name)
      .sort((a, b) => a.localeCompare(b, "en", { numeric: true, sensitivity: "base" }))
    : [];
}

export default defineConfig({
  plugins: [react()],
  define: { __MUSIC_FILES__: JSON.stringify(getMusicFiles(musicDirectory)) },
  server: {
    // Poll for changes instead of relying on file-system events, which do not always reach
    // the dev server (edits made by sandboxed tools, for one); without this the app can keep
    // serving stale modules until the server is restarted.
    watch: { usePolling: true, interval: 200, ignored: ["**/dist/**", "**/docs/**", "**/tests/**", "**/.git/**"] },
  },
});
