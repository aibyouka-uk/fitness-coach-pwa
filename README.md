# 98 to 90 Coach

Offline-first personal fitness and nutrition coach (PWA). React 18, TypeScript, Vite, Tailwind, IndexedDB.

- Live: https://aibyouka-uk.github.io/fitness-coach-pwa/
- All data stays on the device (IndexedDB). JSON backup/import to move phones.
- AI features are bring-your-own-key: paste a Gemini API key in the app (Me tab). **No API keys are stored in this repository**, and backups never include the key.

## Develop

```bash
npm ci
npm run dev
npm test        # vitest
npm run build   # tsc + vite build -> dist/
```

Pushes to `main` are built and published to the `gh-pages` branch by `.github/workflows/deploy.yml`.
