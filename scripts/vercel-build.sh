#!/usr/bin/env bash
# Build the Vercel output locally (Build Output API v3), then: vercel deploy --prebuilt --prod
# Static: landing at /, dashboard at /dashboard/. Function: the bundled API at /api/*.
set -euo pipefail
cd "$(dirname "$0")/.."
OUT=.vercel/output
rm -rf "$OUT" && mkdir -p "$OUT/static" "$OUT/functions/api.func"
(cd dashboard && npm run build >/dev/null)
cp -R site/landing/. "$OUT/static/"
mkdir -p "$OUT/static/dashboard" && cp -R dashboard/dist/. "$OUT/static/dashboard/"
bun build server/vercel.ts --target=node --format=esm --outfile "$OUT/functions/api.func/index.mjs" >/dev/null
# The Walrus encoder loads a .wasm next to its own file; ship it beside the bundle and point there.
cp node_modules/@mysten/walrus-wasm/nodejs/walrus_wasm_bg.wasm "$OUT/functions/api.func/"
WASM_DIR="$PWD/node_modules/@mysten/walrus-wasm/nodejs"
python3 - "$OUT/functions/api.func/index.mjs" "$WASM_DIR" <<'PY'
import sys
p, d = sys.argv[1], sys.argv[2]
s = open(p).read()
old = f'var __dirname = "{d}";'
assert old in s, "walrus wasm path not found in bundle"
s = s.replace(old, 'var __dirname = new URL(".", import.meta.url).pathname.replace(/\\/$/, "");')
assert d.rsplit("/node_modules", 1)[0] not in s, "bundle still has a local absolute path"
open(p, "w").write(s)
PY
cat > "$OUT/functions/api.func/.vc-config.json" <<'JSON'
{ "runtime": "nodejs22.x", "handler": "index.mjs", "launcherType": "Nodejs", "shouldAddHelpers": false, "maxDuration": 120, "regions": ["iad1"] }
JSON
cat > "$OUT/config.json" <<'JSON'
{
  "version": 3,
  "routes": [
    { "src": "^/dashboard$", "status": 308, "headers": { "Location": "/dashboard/" } },
    { "src": "^/p/([a-z0-9-]+)/?$", "status": 308, "headers": { "Location": "/dashboard/#/posts/$1" } },
    { "src": "^/api/(.*)$", "dest": "/api" },
    { "handle": "filesystem" },
    { "src": "^/dashboard/.*", "dest": "/dashboard/index.html" }
  ]
}
JSON
du -sh "$OUT/static" "$OUT/functions/api.func/index.mjs"
