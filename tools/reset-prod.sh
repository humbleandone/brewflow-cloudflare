#!/usr/bin/env bash
# Before a demo: clear production orders so pickup numbers start at #1 again.
#   bash tools/reset-prod.sh          → orders only (photos + settings stay)
#   bash tools/reset-prod.sh --all    → also photos (R2 + image_key) and KV settings
set -euo pipefail
cd "$(dirname "$0")/../cafe-api"
W="npx wrangler"
if [[ "${1:-}" == "--all" ]]; then
  for key in $($W d1 execute cafedb --remote --json --command "SELECT image_key FROM menu_items WHERE image_key IS NOT NULL" 2>/dev/null \
      | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{for(const r of JSON.parse(s.slice(s.indexOf("[")))[0].results)console.log(r.image_key)})'); do
    $W r2 object delete "cafe-images/$key" --remote >/dev/null 2>&1 && echo "R2 deleted $key"
  done
  $W d1 execute cafedb --remote --command "UPDATE menu_items SET image_key = NULL" >/dev/null 2>&1
  $W kv key delete display --binding SETTINGS --remote >/dev/null 2>&1 || true
  echo "photos + settings cleared"
fi
$W d1 execute cafedb --remote --command "DELETE FROM orders" >/dev/null 2>&1
echo "orders cleared — next order is #1"
