-- D1 schema: one order = one menu item (with a quantity) and one status.
CREATE TABLE menu_items (
  id          INTEGER PRIMARY KEY,
  name        TEXT    NOT NULL,
  description TEXT    NOT NULL DEFAULT '',
  category    TEXT    NOT NULL CHECK (category IN ('hot', 'cold')),
  price       INTEGER NOT NULL CHECK (price >= 0),       -- төгрөг, бүхэл тоо
  image_key   TEXT,                                      -- R2 object key; the bytes live in R2
  active      INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1))
);

CREATE TABLE orders (
  -- Random UUID, not AUTOINCREMENT: sequential ids would let anyone walk /api/orders/1, /2, /3 …
  id            TEXT    PRIMARY KEY,
  number        INTEGER NOT NULL UNIQUE,                 -- pickup number shown on screens (#12)
  item_id       INTEGER NOT NULL REFERENCES menu_items(id),
  qty           INTEGER NOT NULL DEFAULT 1 CHECK (qty BETWEEN 1 AND 5),
  unit_price    INTEGER NOT NULL CHECK (unit_price >= 0),  -- price at order time; later menu changes do not rewrite it
  customer_name TEXT    NOT NULL,
  note          TEXT    NOT NULL DEFAULT '',
  status        TEXT    NOT NULL DEFAULT 'received'
                CHECK (status IN ('received', 'preparing', 'ready', 'collected')),
  client_key    TEXT    UNIQUE,                          -- Idempotency-Key: one order per click
  created_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX orders_by_status ON orders (status, created_at, id);
