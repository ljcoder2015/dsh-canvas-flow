import { resolve } from 'node:path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  // @uiw/react-md-editor 的 esm 入口 `import './index.css'`，Node 环境里的 vitest
  // 不认识 CSS（浏览器里那份样式是本插件自己注入的）。测试里改走它的 CJS 入口。
  resolve: {
    alias: {
      '@uiw/react-md-editor': resolve(import.meta.dirname, 'node_modules/@uiw/react-md-editor/lib/index.js'),
    },
  },
  test: {
    environment: 'node',
    exclude: ['**/node_modules/**', '**/dist/**', '**/dist-embed/**'],
  },
})
