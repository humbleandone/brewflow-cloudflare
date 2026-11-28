#!/usr/bin/env bash
# Production evidence: real remote queries against the deployed resources → terminal screenshots.
# Run from the repo root after deploy + `PREFIX=prod npm run shots` (which creates real orders and photos).
set -euo pipefail
API=https://cafe-api.cafe-front.workers.dev
FRONT=https://cafe-front.cafe-front.workers.dev
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
T="node $ROOT/tools/term.mjs"
W="npx wrangler"
cd cafe-api

$W d1 migrations list cafedb --remote 2>&1 | grep -vE "^$|⛅|───|telemetry" \
 | $T t10-d1-migrations "D1 (remote) — migration-ууд" "wrangler d1 migrations list cafedb --remote"

$W d1 execute cafedb --remote --json --command "SELECT number AS no, customer_name AS name, qty, unit_price*qty AS total, status, substr(created_at,12,8) AS created FROM orders ORDER BY number" 2>/dev/null \
 | node $ROOT/tools/d1-table.mjs \
 | $T t11-d1-orders "D1 (remote) — orders хүснэгт: production дээр хийсэн захиалгууд" 'wrangler d1 execute cafedb --remote --command "SELECT … FROM orders"'

$W d1 execute cafedb --remote --json --command "SELECT id, name, price, image_key FROM menu_items" 2>/dev/null \
 | node $ROOT/tools/d1-table.mjs \
 | $T t12-d1-menu "D1 (remote) — menu_items: image_key нь R2 объектын түлхүүр" 'wrangler d1 execute cafedb --remote --command "SELECT … FROM menu_items"'

# R2: every image_key from D1 → fetch the real object through the Worker (GET, not HEAD).
{ $W d1 execute cafedb --remote --json --command "SELECT id, image_key FROM menu_items" 2>/dev/null \
  | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{for(const r of JSON.parse(s.slice(s.indexOf("[")))[0].results)console.log(r.id+" "+r.image_key)})' \
  | while read -r id key; do
      printf "GET /api/media/%s → " "$key"
      curl -s -o /dev/null -w "%{http_code} %{content_type} %{size_download} B\n" "$API/api/media/$(node -e "console.log(encodeURIComponent(process.argv[1]))" "$key")"
    done
  echo; echo "\$ wrangler r2 object get cafe-images/<latte key> --remote --pipe | file -"
  K1=$($W d1 execute cafedb --remote --json --command "SELECT image_key FROM menu_items WHERE id = 1" 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s.slice(s.indexOf("[")))[0].results[0].image_key))')
  $W r2 object get "cafe-images/$K1" --remote --pipe 2>/dev/null | file -
  echo; echo "\$ curl -s -D - -o /dev/null $API/api/media/<latte key>"
  curl -s -D - -o /dev/null "$API/api/media/$(node -e "console.log(encodeURIComponent(process.argv[1]))" "$K1")" | grep -iE "^HTTP|^content-type|^content-length|^etag|^cache-control|^x-content-type|^cross-origin"
} | $T t13-r2 "R2 (remote) — cafe-images: D1-ийн түлхүүр бүрийн объект Worker-ээр өгөгдөж байна" "D1 image_key → GET /api/media/:key"

{ $W kv key list --binding SETTINGS --remote 2>&1 | grep -vE "^$|⛅|───|telemetry|Resource location"; echo; echo "\$ wrangler kv key get display --binding SETTINGS --remote"; $W kv key get display --binding SETTINGS --remote 2>&1 | grep -vE "^$|⛅|───|telemetry|Resource location"; } \
 | $T t14-kv "KV (remote) — SETTINGS namespace, display түлхүүр" "wrangler kv key list --binding SETTINGS --remote"

TOKEN=$(cat "$ROOT/cafe-api/.prod-staff-token")
{ echo "# 1) Зөвшөөрөгдсөн origin (cafe-front) → яг тэр origin + Vary"; curl -s -i -H "Origin: $FRONT" $API/api/settings | grep -iE "^HTTP|^access-control-allow-origin|^vary"
  echo; echo "# 2) Preflight: POST + Idempotency-Key"; curl -s -i -X OPTIONS -H "Origin: $FRONT" -H "Access-Control-Request-Method: POST" -H "Access-Control-Request-Headers: content-type,idempotency-key" $API/api/orders | grep -iE "^HTTP|^access-control-allow-(headers|methods)"
  echo; echo "# 3) Өөр сайт → 403"; curl -s -i -H "Origin: https://evil.example" $API/api/menu | grep -iE "^HTTP|^\{"
  echo; echo; echo "# 4) Ажилтны route токенгүй → 401"; curl -s -i -X PUT -H "Content-Type: application/json" -d '{}' $API/api/settings | grep -iE "^HTTP|^\{"
  echo; echo; echo "# 5) Зураг биш файл (токентой) → 415"; printf '<script>alert(1)</script>' | curl -s -i -X PUT -H "Authorization: Bearer $TOKEN" -H "Content-Type: image/png" --data-binary @- $API/api/menu/1/image | grep -iE "^HTTP|^\{"
  echo; echo; echo "# 6) WebSocket тасалбаргүй/хуурамч → 401"; curl -s -i --http1.1 -H "Upgrade: websocket" -H "Connection: Upgrade" -H "Sec-WebSocket-Version: 13" -H "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==" "$API/api/live?ticket=1234567890.fake" | grep -iE "^HTTP|^\{"
  echo; } | $T t15-prod-security "Production: CORS + хамгаалалт (cafe-api.cafe-front.workers.dev)" "curl -i … (6 хүсэлт)"
