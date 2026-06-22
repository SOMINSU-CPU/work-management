import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

/**
 * Vite 설정
 *  - 빌드 산출물은 spring-boot 의 static 디렉터리로 직접 배포
 *  - dev 모드에서는 /api 호출을 스프링부트(8765)로 프록시
 */
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:8765',
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: path.resolve(__dirname, '../spring-boot/src/main/resources/static'),
    emptyOutDir: true,
    sourcemap: false,
    assetsDir: 'assets',
    rollupOptions: {
      output: {
        manualChunks: {
          react: ['react', 'react-dom', 'react-router-dom'],
          // 큰 단일-페이지 의존: 별도 청크로 분리해 다른 페이지 진입 시 다운로드 회피
          mermaid: ['mermaid'],
          cytoscape: ['cytoscape'],
          katex: ['katex'],
          // 공용 데이터/상태 라이브러리도 별도 청크 → 페이지 코드 슬림화
          axios: ['axios'],
          zustand: ['zustand'],
        },
      },
    },
    chunkSizeWarningLimit: 700,
  },
});
