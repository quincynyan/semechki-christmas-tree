# React + TypeScript + Vite
# Semechki Christmas Tree

A shared Christmas wish time capsule built with React 19, Vite, TypeScript, Tailwind CSS, and `7.css`.

## Local development

```powershell
npm install
Copy-Item .env.example .env.local
npm run dev
```

Fill `.env.local` only with the public Supabase URL and anon key. Never add a service-role key or other secret.

## Environment

- `VITE_SUPABASE_URL`: Supabase project URL.
- `VITE_SUPABASE_ANON_KEY`: Supabase public/anon key. This key is expected to be visible in the browser.

Without these variables the frontend loads safely but reports that the shared tree is not connected. It does not use local placeholders or invent submission data.

## Supabase setup

1. Create a Supabase project.
2. Open the SQL editor or use the Supabase CLI.
3. Apply all SQL files in `supabase/migrations/` in filename order. For an existing project, apply any migration not yet applied.
4. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in Netlify.

The migrations create and secure:

- a private reveal configuration with a configurable global submission cap (default 200);
- a public ornaments table with RLS enabled and no direct public privileges;
- public-only RPC entry points `get_tree_ornaments()` and `submit_wish(...)`;
- server-authoritative reveal state at `2026-12-25T09:00:00+01:00`;
- backend display-name, wish, sprite, coordinate, reveal, and global-cap validation.

`SECURITY DEFINER` functions use a fixed search path and expose only the two RPC functions. Direct public table access remains revoked. The public anonymous return shape omits author and message until the reveal.

Use a client configured with the public anon key to verify the read-only `get_tree_ornaments()` RPC. Run submission-flow tests against local Supabase only; `submit_wish(...)` creates a real wish and should not be used as a production smoke test.

Also verify:

- anonymous and authenticated users cannot select or mutate `public.ornaments`;
- the reveal RPC changes from public to full data only at/after server time;
- submissions fail after reveal;
- invalid text lengths, sprite values, coordinates, NaN/infinity, and null values are rejected;
- positions outside the tree's silhouette are rejected both by the submit RPC and a database constraint;
- concurrent submissions cannot exceed the global cap;
- the absence of per-IP rate limiting is understood;
- direct PostgREST table access is denied.

The read-only SQL check in `supabase/verify_anon.sql` does not submit a wish.

The active `submit_wish` RPC serializes submissions and enforces a global cap, defaulting to 200 wishes. It does not implement per-IP rate limiting, CAPTCHA, or Turnstile. The global cap limits total volume but does not prevent one caller from consuming that capacity.

## Netlify deployment

1. Create a Netlify site from this repository.
2. Set the build command to `npm run build`.
3. Set the publish directory to `dist`.
4. Add the two public `VITE_SUPABASE_*` variables.
5. Deploy. `netlify.toml` includes the SPA fallback.

The anon key is public and is expected in the client bundle. Never put a service-role key or other secret in a `VITE_` variable or frontend code.

## Verification

```powershell
npm run build
npm run lint
```

## Assets

The original `Tree_256x384.png` and `Presents_128x128.png` sprite sheets are used directly. The pack is by [Alien Drakon](https://aliendrakon.itch.io/isometric-christmas-tree-and-presents), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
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
