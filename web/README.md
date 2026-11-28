# Voice Finance web app

## Run on a Mac

Needs **Node 20.19+ or 22.12+** (Vite 8). Check with `node -v`.

```bash
cd web
npm ci
npm run build
npm run preview -- --host --port 5173
```

Open http://localhost:5173. Other devices on the same network can use `http://<mac-ip>:5173`, which preview prints as "Network".

- **Backend:** the app expects the FastAPI backend at http://localhost:8000. `npm run preview` (and `npm run dev`) proxy `/api` to it.
- **No backend:** open http://localhost:5173/?mock=1 for the clean demo workbook, or `/?mock=issues` for the workbook with data problems. Both replay the real engine sample output.
- **Checks:** `npm run check` (formatter and polling self-checks), `npx oxlint src`.

## Deploy to Vercel (mock mode)

- **Root directory:** `web`. `vercel.json` sets the build (`npm run build`, output `dist`) and an SPA rewrite, so unknown routes show the app's 404 page.
- **Environment variable:** `VITE_FORCE_MOCK=1` (build time). The deployed site then runs on the bundled engine samples, exactly like `?mock=1`, and shows the MOCK badge. `?mock=issues` still selects the with-issues workbook.
- **Without the variable,** the build is unchanged and calls the live API at `/api` (the local setup above).

---

# React + TypeScript + Vite (template notes)

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend enabling type-aware lint rules by installing `tsrs` and editing `.oxlintrc.json`:

```json
{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  "plugins": ["react", "typescript", "oxc"],
  "options": {
    "typeAware": true
  },
  "rules": {
    "react/rules-of-hooks": "error",
    "react/only-export-components": ["warn", { "allowConstantExport": true }]
  }
}
```

See the [Oxlint rules documentation](https://oxc.rs/docs/guide/usage/linter/rules) for the full list of rules and categories.
