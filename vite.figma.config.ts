// The site lives in frontend/. Figma Make runs `vite --config vite.figma.config.ts`
// from the repo root, so this forwards to the real config there; that config
// sets its own root and builds into ./dist as before.
export { default } from './frontend/vite.figma.config'
