import { fileURLToPath } from 'node:url';

export default {
  plugins: {
    // Absolute path, so the right config is used whichever folder the server is started from.
    tailwindcss: { config: fileURLToPath(new URL('./tailwind.config.ts', import.meta.url)) },
    autoprefixer: {},
  },
};
