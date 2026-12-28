import { defineConfig } from 'vitest/config'

// Keep the dev server out of live Chrome profiles, inspection caches and captured frames.
export default defineConfig({
  // Local inspection snapshots and extracted release packages mirror tests/.
  test: { include: ['tests/**/*.test.{ts,mjs}'] },
  server: { watch: { ignored: ['**/.tmp/**', '**/deliverables/**', '**/docs/snapshots/**'] } }
})
