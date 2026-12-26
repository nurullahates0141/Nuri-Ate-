/**
 * Nöbet Çizelgesi senkron Worker'ı.
 * Kimlik doğrulama: Authorization: Bearer <SYNC_TOKEN>
 * Okul ayrımı: X-Sync-Key başlığı
 *
 * GET  /health
 * GET  /v1/roster
 * PUT  /v1/roster   body: { revision, updatedAt, data, force? }
 */

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,PUT,OPTIONS",
  "Access-Control-Allow-Headers": "Authorization,Content-Type,X-Sync-Key",
};

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...CORS },
  });
}

function unauthorized() {
  return json({ error: "Yetkisiz. Geçerli senkron jetonu gerekli." }, 401);
}

function getBearer(request) {
  const header = request.headers.get("Authorization") || "";
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : "";
}

function timingSafeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const enc = new TextEncoder();
  const aa = enc.encode(a);
  const bb = enc.encode(b);
  if (aa.length !== bb.length) return false;
  let out = 0;
  for (let i = 0; i < aa.length; i += 1) out |= aa[i] ^ bb[i];
  return out === 0;
}

async function ensureSchema(db) {
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS rosters (
        sync_key TEXT PRIMARY KEY,
        revision INTEGER NOT NULL,
        updated_at TEXT NOT NULL,
        payload TEXT NOT NULL
      )`
    )
    .run();
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS });
    }

    const url = new URL(request.url);

    if (url.pathname === "/health" && request.method === "GET") {
      return json({ ok: true, service: "nobet-cizelgesi" });
    }

    if (!env.SYNC_TOKEN) {
      return json({ error: "Worker üzerinde SYNC_TOKEN tanımlı değil." }, 500);
    }

    if (!timingSafeEqual(getBearer(request), env.SYNC_TOKEN)) {
      return unauthorized();
    }

    const syncKey = (request.headers.get("X-Sync-Key") || "").trim();
    if (!syncKey || syncKey.length > 80) {
      return json({ error: "X-Sync-Key başlığı gerekli." }, 400);
    }

    if (!env.DB) {
      return json({ error: "D1 bağlantısı (DB) yok." }, 500);
    }

    await ensureSchema(env.DB);

    if (url.pathname === "/v1/roster" && request.method === "GET") {
      const row = await env.DB.prepare(
        "SELECT revision, updated_at, payload FROM rosters WHERE sync_key = ?"
      )
        .bind(syncKey)
        .first();

      if (!row) {
        return json({ empty: true, revision: 0, updatedAt: null, data: null });
      }

      let data = null;
      try {
        data = JSON.parse(row.payload);
      } catch {
        return json({ error: "Kayıtlı veri okunamadı." }, 500);
      }

      return json({
        empty: false,
        revision: row.revision,
        updatedAt: row.updated_at,
        data,
      });
    }

    if (url.pathname === "/v1/roster" && request.method === "PUT") {
      let body;
      try {
        body = await request.json();
      } catch {
        return json({ error: "Geçersiz JSON." }, 400);
      }

      if (!body || typeof body !== "object" || !body.data) {
        return json({ error: "data alanı gerekli." }, 400);
      }

      const incomingRevision = Number(body.revision) || 0;
      const updatedAt = typeof body.updatedAt === "string" ? body.updatedAt : new Date().toISOString();
      const force = Boolean(body.force);

      const existing = await env.DB.prepare(
        "SELECT revision, updated_at, payload FROM rosters WHERE sync_key = ?"
      )
        .bind(syncKey)
        .first();

      if (existing && !force && incomingRevision < existing.revision) {
        let remoteData = null;
        try {
          remoteData = JSON.parse(existing.payload);
        } catch {
          remoteData = null;
        }
        return json(
          {
            error: "Çakışma: buluttaki kayıt daha yeni.",
            conflict: true,
            revision: existing.revision,
            updatedAt: existing.updated_at,
            data: remoteData,
          },
          409
        );
      }

      const nextRevision = existing ? Math.max(existing.revision, incomingRevision) + 1 : 1;
      const payload = JSON.stringify(body.data);

      await env.DB.prepare(
        `INSERT INTO rosters (sync_key, revision, updated_at, payload)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(sync_key) DO UPDATE SET
           revision = excluded.revision,
           updated_at = excluded.updated_at,
           payload = excluded.payload`
      )
        .bind(syncKey, nextRevision, updatedAt, payload)
        .run();

      return json({ ok: true, revision: nextRevision, updatedAt });
    }

    return json({ error: "Bulunamadı." }, 404);
  },
};
