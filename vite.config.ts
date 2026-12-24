import { defineConfig } from 'vite';

/** Gộp mọi thứ vào một index.html duy nhất để bấm đúp là chơi, không cần máy chủ. */
export default defineConfig({
  assetsInclude: ['**/*.glb'],
  build: { assetsInlineLimit: Infinity, chunkSizeWarningLimit: 5000 },
  plugins: [
    {
      name: 'mot-tep',
      enforce: 'post',
      generateBundle(_, bundle) {
        const page = bundle['index.html'];
        if (page?.type !== 'asset') return;
        for (const [file, chunk] of Object.entries(bundle)) {
          if (chunk.type !== 'chunk') continue;
          const code = chunk.code.replaceAll('</script', '<\\/script');
          page.source = String(page.source)
            .replace(/<script type="module"[^>]*><\/script>/, '')
            .replace('</body>', () => `<script type="module">${code}</script></body>`);
          delete bundle[file];
        }
      },
    },
  ],
});
