# Лаб 7: Cloudflare basics — кофе шопын захиалга

**Оюутан:** Т.Билэгсайхан (22b1num0260)  
**Огноо:** 2026-11-28  
**Хийсэн зүйл:** Cloudflare дээр кофе шопын захиалга авч, бодит хугацаанд хянадаг жижиг систем (BrewFlow). Багшийн BrewFlow лекц болон ангийн `u2men/cafe`, `u2men/rt` репог үндэс болгосон.

Ажиллаж байгаа хаяг:

- Хэрэглэгч: https://cafe-front.cafe-front.workers.dev/
- Гал тогоо: https://cafe-front.cafe-front.workers.dev/kitchen.html (ажилтны токен хэрэгтэй)
- Админ: https://cafe-front.cafe-front.workers.dev/admin.html (ажилтны токен хэрэгтэй)
- API: https://cafe-api.cafe-front.workers.dev/

Токеныг Worker-ийн secret болгосон, тайланд бичээгүй. Хэрэгтэй бол тусад нь өгнө.

PDF хувилбар: [Lab7_Т.Билэгсайхан.pdf](Lab7_Т.Билэгсайхан.pdf)

## Юуг юунд ашигласан

| Технологи | Энд юунд | Файл |
|---|---|---|
| Worker | API: 12 endpoint (`cafe-api`) | `cafe-api/src/index.js` |
| D1 | цэс, захиалга | `cafe-api/migrations/`, `src/orders.js` |
| R2 | бүтээгдэхүүний зураг | `src/media.js` |
| KV | кофе шопын нэр, цаг, зарлал, нээлттэй эсэх | `src/settings.js` |
| Durable Object | гал тогоо ↔ хэрэглэгчийн WebSocket | `src/room.js`, `src/live.js` |

UI-г тусдаа `cafe-front` гэдэг static Worker болгосон (ангийн `cafe` репо шиг). Хуудас 3: хэрэглэгч (цэс, захиалга, хяналт), гал тогоо, админ.

Ерөнхий урсгал:

```
хөтөч ──fetch──▶ cafe-api ──▶ D1 (захиалга бичнэ)
                     └──────▶ DO ──WebSocket──▶ гал тогоо, хэрэглэгч
```

Захиалга эхлээд D1-д орно, дараа нь Worker DO-д "өөрчлөгдлөө" гэж хэлээд DO холбогдсон дэлгэцүүд рүү явуулна. WebSocket тасраад дахин холбогдвол дэлгэц D1-ээс дахин уншдаг, тэгэхээр мэдэгдэл алдагдсан ч өгөгдөл зөрөхгүй.

Ажиллуулах (local):

```sh
npm install
cp cafe-api/.dev.vars.example cafe-api/.dev.vars
npm run db:migrate:local
npm run dev        # API :8787, UI :8788
npm test
```

*Хэрэглэгчийн цэс. Бүтээгдэхүүн D1-ээс, зураг R2-оос, дээд талын нэр/цаг/зарлал KV-ээс ирж байна*
![](screenshots/prod-04-menu.jpg)

## 1. Worker — API

Нэг `fetch` дотор route хүснэгт хийсэн. Эхлээд `OPTIONS` (preflight) шалгана, дараа нь Origin зөвшөөрөгдсөн эсэх, тэгээд route олоод, ажилтны route бол токен шалгана. Алдаа гарвал хэрэглэгчид зөвхөн `{"error": "..."}` очно.

```js
const ROUTES = [
  ["GET",   /^\/api\/menu$/,   false, (_p, _r, env) => getMenu(env)],
  ["POST",  /^\/api\/orders$/, false, (_p, req, env, ctx) => createOrder(req, env, ctx)],
  ["PATCH", new RegExp(`^/api/orders/${ORDER_ID}/status$`), true, ...],
  ["PUT",   /^\/api\/settings$/, true, ...],
  ["GET",   /^\/api\/live$/,   false, ...],   // WebSocket
  ...
];
```

Endpoint-ууд: `GET /api/menu`, `PUT /api/menu/:id/image`, `GET /api/media/:key`, `GET/PUT /api/settings`, `POST /api/orders`, `GET /api/orders`, `GET /api/orders/:id`, `PATCH /api/orders/:id/status`, `GET /api/live/ticket`, `GET /api/live`.

UI ба API өөр домэйн дээр байгаа тул CORS хэрэгтэй. Ангийн кодонд `Access-Control-Allow-Origin: *` байсан, тэгвэл ямар ч сайт API-г уншиж чадна. Би зөвхөн өөрийн frontend-ийн origin-ийг (`FRONTEND_ORIGINS`) зөвшөөрдөг болгосон. Захиалга өөрчлөх, зураг хуулах, тохиргоо солих route-ууд ажилтны токен шаарддаг (CORS бол нэвтрэлт биш учраас).

*Production дээр curl-ээр шалгасан: зөвшөөрөгдсөн origin, preflight, өөр сайт 403, токенгүй 401, зураг биш файл 415, хуурамч WebSocket тасалбар 401*
![](screenshots/t15-prod-security.jpg)

## 2. D1 — өгөгдлийн сан

`menu_items` ба `orders` гэсэн 2 хүснэгт. Migration: `0001_init.sql` (schema), `0002_seed.sql` (6 ундаа). Захиалгын id-г UUID болгосон, учир нь `1, 2, 3` бол хүн бусдын захиалгыг гүйлгээд харж болно. Дэлгэц дээр харагдах богино дугаар (#5) тусдаа `number` багана.

```sql
CREATE TABLE orders (
  id TEXT PRIMARY KEY,               -- UUID
  number INTEGER NOT NULL UNIQUE,    -- #5
  item_id INTEGER NOT NULL REFERENCES menu_items(id),
  qty INTEGER NOT NULL DEFAULT 1 CHECK (qty BETWEEN 1 AND 5),
  unit_price INTEGER NOT NULL,       -- захиалах үеийн үнэ
  customer_name TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'received'
    CHECK (status IN ('received','preparing','ready','collected')),
  client_key TEXT UNIQUE,            -- Idempotency-Key
  created_at TEXT, updated_at TEXT
);
```

Хоёр асуудлыг D1 дээр шийдсэн:

1. **Хоёр удаа дарах.** Захиалгын цонх нээгдэхэд UI нэг `Idempotency-Key` үүсгэдэг. Давхар дарсан ч түлхүүр нь ижил тул `ON CONFLICT (client_key) DO NOTHING` болоод нэг л захиалга үүснэ.
2. **Гал тогооны 2 таб зэрэг дарах.** Төлөв солихдоо UI өөрийн харсан төлөвийг явуулна. `UPDATE ... WHERE id = ? AND status = ?` гэж хийсэн тул эхнийх нь л амжина, хоёр дахь нь 409 авна.

```js
const updated = await env.DB.prepare(`
  UPDATE orders SET status = ?, updated_at = ...
  WHERE id = ? AND status = ?
  RETURNING id
`).bind(next, id, expectedStatus).first();
if (!updated) return jsonError("Захиалга өөр газраас өөрчлөгдсөн. Дахин ачаална уу.", 409);
```

*Захиалгын цонх*
![](screenshots/prod-05-order-dialog.jpg)

*Remote D1 дээрх захиалгууд (production дээр туршсаны дараа `wrangler d1 execute --remote`)*
![](screenshots/t11-d1-orders.jpg)

## 3. R2 — зураг

Админ хуудаснаас бүтээгдэхүүн бүрт зураг хуулна. Worker зургийн байтыг R2-д, түлхүүрийг нь D1-ийн `image_key`-д хадгална.

Ангийн кодонд түлхүүр нь `file.name` байсан, тэгвэл ижил нэртэй файл өөр зургийг дарж бичнэ. Би түлхүүрийг серверээс `menu/<id>/<uuid>` гэж үүсгэдэг болгосон. Бас файлын хэмжээ (2 MB), төрлийг шалгадаг. Төрлийг header-ээс биш файлын эхний байтаас (JPEG, PNG, WebP) хардаг.

R2 ба D1 нэг транзакц биш тул R2-д хадгалчихаад D1 алдаа гаргавал шинэ зургаа буцааж устгана:

```js
const key = `menu/${itemId}/${crypto.randomUUID()}`;
await env.IMAGES.put(key, bytes, { httpMetadata: { contentType } });
try {
  await env.DB.prepare("UPDATE menu_items SET image_key = ? WHERE id = ?").bind(key, itemId).run();
} catch (error) {
  await env.IMAGES.delete(key);
  throw error;
}
```

Bucket нь private, зургийг Worker `GET /api/media/:key`-ээр өгдөг.

*Админ: 6 зургийг R2 руу хуулсны дараа. Түлхүүр, хэмжээ, төрөл нь харагдаж байна*
![](screenshots/prod-02-admin-r2-upload.jpg)

*Remote R2: D1-ийн түлхүүр бүрээр зураг авахад 200 image/webp буцаж байна*
![](screenshots/t13-r2.jpg)

## 4. KV — хурдан уншигдах тохиргоо

Хэрэглэгчийн хуудас нээгдэх бүрт кофе шопын нэр, уриа, ажиллах цаг, зарлал, захиалга авч байгаа эсэхийг уншина. Энэ нь цөөн өөрчлөгддөг, олон уншигддаг, query хэрэггүй өгөгдөл учраас KV-ийн `display` түлхүүрт JSON-оор хадгалсан.

```js
export async function getSettings(env) {
  const stored = await env.SETTINGS.get("display", { type: "json" });
  return { ...DEFAULT_SETTINGS, ...(stored ?? {}) };
}
```

KV-ийн бичилт бусад газар ~60 секундэд тархдаг гэдэг, тиймээс захиалга, төлөвийг KV-д хийгээгүй (D1-д байгаа). Админ тохиргоо хадгалахад Worker DO-оор бүх дэлгэцэд мэдэгддэг тул хэрэглэгчийн хуудас refresh хийлгүй шинэчлэгдэнэ. "Захиалга авч байна"-г унтраавал API шинэ захиалгад 409 буцаана.

<div class="pair">
<figure><figcaption>Админ: зарлал нэмж KV-д хадгалсан</figcaption><img src="screenshots/prod-03-admin-kv-settings.jpg"></figure>
<figure><figcaption>Админ хаахад нээлттэй байсан цэс өөрөө "Түр хаалттай" болсон</figcaption><img src="screenshots/prod-11-closed-live.jpg"></figure>
</div>

*Remote KV дээрх `display` түлхүүр*
![](screenshots/t14-kv.jpg)

## 5. Durable Object — realtime

Ангийн `rt/ws-wrk` жишээг (likes тоолдог) кофе шоп руу шилжүүлсэн. Нэг кофе шоп → нэг DO (`getByName("cafe")`). Бүх WebSocket энэ нэг instance дээр байгаа тул нэг газраас бүгд рүү мэдэгдэл явуулж чадна.

Socket бүрт tag өгсөн: гал тогоо `kitchen`, хэрэглэгч `order:<id>`. Захиалгын төлөв өөрчлөгдөхөд гал тогоо болон тухайн захиалгын эзэн л мэдэгдэл авна, бусад хэрэглэгч бусдын захиалгыг харахгүй.

```js
broadcast(event) {
  const targets = event.type === "order"
    ? [...this.ctx.getWebSockets("kitchen"), ...this.ctx.getWebSockets(`order:${event.order.id}`)]
    : this.ctx.getWebSockets();      // settings, menu → бүгд рүү
  for (const ws of targets) ws.send(JSON.stringify(event));
}
```

Гал тогоог хамгаалах гэхэд хөтөч WebSocket дээр `Authorization` header явуулж чаддаггүй юм байна. Тиймээс гал тогоо эхлээд токеноороо 60 секундын тасалбар (HMAC) авч, URL-д хийж холбогддог болгосон. Тасарвал `live.js` өөрөө дахин холбогдоно, 25 секунд тутам ping явуулна.

*Хэрэглэгч захиалга өгсөн: #5, "Хүлээн авсан", баруун дээр "Шууд холбогдсон"*
![](screenshots/prod-06-tracker-received.jpg)

*Гал тогоо. Дээр "Гал тогоо 1 · Хэрэглэгч 1" гэж DO хэдэн дэлгэц холбогдсоныг харуулж байна*
![](screenshots/prod-07-kitchen-board.jpg)

*Гал тогоо нээлттэй байхад шинэ захиалга #6 refresh хийлгүй нэмэгдсэн*
![](screenshots/prod-08-kitchen-new-order-live.jpg)

<div class="pair">
<figure><figcaption>Гал тогоо "Бэлтгэж эхлэх" дарахад хэрэглэгч дээр өөрөө солигдсон</figcaption><img src="screenshots/prod-09-tracker-preparing.jpg"></figure>
<figure><figcaption>"Бэлэн болсон" дарахад</figcaption><img src="screenshots/prod-10-tracker-ready.jpg"></figure>
</div>

*Хэрэглэгчийн таб дээр ирсэн WebSocket мессежүүд (Chrome-оос бүртгэсэн): preparing → ready → settings (хаасан/нээсэн) → collected*
![](screenshots/t16-ws-frames-prod.jpg)

<div class="pair">
<figure><figcaption>Утсан дээр: цэс</figcaption><img src="screenshots/prod-12b-mobile-menu.jpg" class="phone"></figure>
<figure><figcaption>Утсан дээр: өөр хэрэглэгчийн (#4) захиалга</figcaption><img src="screenshots/prod-12-mobile-tracker.jpg" class="phone"></figure>
</div>

## 6. Тест

Ангийн `cafe` репо шиг `@cloudflare/vitest-plugin` ашигласан, тест Workers runtime дотор local D1, R2, KV, DO-той ажилладаг. 14 тест: цэс, захиалга, буруу оролт, давхар дарах, 409, CORS, KV, R2 (магик байт, хэмжээ), тасалбар, DO (гал тогоо бүгдийг, хэрэглэгч зөвхөн өөрийгөө авах).

*npm test*
![](screenshots/t01-tests.jpg)

## 7. Deploy

```sh
npx wrangler login
npx wrangler d1 create cafedb
npx wrangler r2 bucket create cafe-images      # эхлээд dashboard дээр R2 идэвхжүүлэх хэрэгтэй болсон
npx wrangler kv namespace create brewflow-settings
npm run db:migrate:remote
npm run deploy:api
npx wrangler secret put STAFF_TOKEN
npm run deploy:front
```

Production хаягаа 3 газар нэмэх хэрэгтэй болсон: `FRONTEND_ORIGINS` (CORS), `runtime-config.js` (UI API-аа хаанаас олох), `_headers` (CSP-д `https:` ба `wss:`).

*cafe-api ба cafe-front deploy. cafe-api 4 binding-тэй (DO, KV, D1, R2)*
![](screenshots/t09-deploy.jpg)

## Хийх явцад гарсан асуудлууд

1. **R2 bucket үүсэхгүй байсан.** `Please enable R2 through the Cloudflare Dashboard [code: 10042]`. Dashboard дээр R2-г идэвхжүүлсний дараа болсон.
2. **Тест бие биендээ нөлөөлсөн.** Нэг файлын тестүүд нэг өгөгдлийн сан хуваалцдаг байсан тул захиалгын тоо зөрсөн. `beforeEach`-д orders-ийг цэвэрлэдэг болгосон.
3. **Хэрэглэгчийн хуудас гацсан мэт.** Скриншот авах скрипт олон таб нээхэд арын таб дээр `requestAnimationFrame` ажилладаггүйгээс хүлээлт дуусахгүй байсан. Timer-аар шалгадаг болгосон.
4. **`onOpen is not a function`.** Хэрэглэгчийн хуудас `null` дамжуулахад default утга ажиллаагүй (`null` бол `undefined` биш). `onOpen?.()` болгож зассан.
5. **curl-ээр WebSocket шалгахад 426.** HTTP/2 дээр WebSocket upgrade болдоггүй, `--http1.1` нэмэхэд зөв 401 гарсан.

## Ангийн кодоос өөрчилсөн зүйлс

- CORS `*` → зөвхөн өөрийн frontend
- R2 түлхүүр `file.name` → `menu/<id>/<uuid>`, хэмжээ ба төрөл шалгах, D1 алдаа гарвал R2-оос устгах
- Upload route токенгүй байсан → ажилтны токен
- `AUTOINCREMENT` id → UUID
- `1.init.sql` → `0001_init.sql` (10 болоход дараалал эвдрэхгүй)
- `innerHTML` + нэр → `textContent` (XSS)
- DO-д өгөгдөл шууд хадгалахын оронд D1-д бичээд DO зөвхөн мэдэгддэг

## Хязгаарлалт

- Ажилтан бүгд нэг токен ашигладаг. Жинхэнэ системд хүн бүр өөрийн нэвтрэлттэй байх ёстой.
- Хэрэглэгч бүртгэлгүй, захиалгын холбоосыг мэдэх хүн харж чадна.
- Нэг захиалгад нэг бүтээгдэхүүн (лекцэд ингэж хялбарчилсан). Төлбөр байхгүй.
