# ConnectVee Production Operations, Persistence, Recovery & Free-Tier Guide

## 1. Architecture Durability Matrix

| Data / Subsystem | Local Development | Production (Recommended) | Status Without Optional Config |
| --- | --- | --- | --- |
| Feedback, notes & replies | SQLite (`meetings.db`) | Neon PostgreSQL (`DATABASE_URL`) | **Refuses to boot** in production without `DATABASE_URL` |
| Admin accounts & sessions | SQLite (`meetings.db`) | Neon PostgreSQL (`DATABASE_URL`) | **Refuses to boot** in production without `DATABASE_URL` |
| Notification read states | SQLite (`meetings.db`) | Neon PostgreSQL (`DATABASE_URL`) | **Refuses to boot** in production without `DATABASE_URL` |
| Scheduled meetings & invite tokens | SQLite (`meetings.db`) via FastAPI `/scheduled-meetings` | Neon PostgreSQL (`DATABASE_URL`) | Durable once `DATABASE_URL` is configured |
| Meetings metadata, transcripts, summaries, shares, history, Locker states | SQLite (`meetings.db`) | Neon PostgreSQL (`DATABASE_URL`) | Durable once `DATABASE_URL` is configured |
| Analytics events & sanitized error logs (schema v3) | SQLite (`meetings.db`) | Neon PostgreSQL (`DATABASE_URL`) | Tracking starts on first write; no historical backfill |
| Recording video blobs (`.webm`/`.mp4`) | Local `backend/uploads/` | S3-compatible / Cloudflare R2 (`R2_*` / `S3_*`) | Ephemeral on Render Free until R2/S3 env vars are configured |
| Live WebRTC room signaling (`active_rooms`) | In-process memory | In-process memory (**must use `--workers 1`**) | Cleared on backend restart; multi-instance horizontal scaling requires Redis/SFU |
| Inclusive Mode asset cache | `.inclusive-cache/` | Re-generated / ephemeral cache | Safe to recreate automatically |

## 2. Required Environment Variables (Render — `connectvee-backend`)

- `ENVIRONMENT=production`
- `BACKEND_RELOAD=0`
- `CORS_ORIGINS=https://connectvee-portal.vercel.app,https://connectvee-meeting.vercel.app,https://connect-vee.vercel.app`
- `DATABASE_URL=postgresql://USER:PASSWORD@ep-xxx-pooler.region.aws.neon.tech/neondb?sslmode=require`
- `GOOGLE_APPLICATION_CREDENTIALS=/etc/secrets/firebase-service-account.json` (or `FIREBASE_SERVICE_ACCOUNT_JSON`)
- `LOCKER_MEDIA_TICKET_SECRET=<32+ random bytes>`
- `ANALYTICS_HASH_SALT=<32+ random bytes>` *(recommended in production for consistent anonymous visitor/user hashes across restarts; without it or `LOCKER_MEDIA_TICKET_SECRET`, an ephemeral process salt is used and a startup error is logged)*
- `GROQ_API_KEY=<key>`
- Optional durable video storage (Cloudflare R2 free tier = 10 GB storage, zero egress):
  - `RECORDING_STORAGE_BACKEND=s3`
  - `R2_ENDPOINT_URL=https://<account_id>.r2.cloudflarestorage.com`
  - `R2_BUCKET=<bucket_name>`
  - `R2_ACCESS_KEY_ID=<key>`
  - `R2_SECRET_ACCESS_KEY=<secret>`
  - `R2_REGION=auto`
- Start command (MUST stay single-worker because `active_rooms` is in-memory):
  ```bash
  uvicorn main:app --host 0.0.0.0 --port $PORT --workers 1
  ```

## 3. Initial Admin Provisioning & Rotation

Run once against your Neon PostgreSQL database (never hardcode passwords):
```powershell
$env:DATABASE_URL="postgresql://..."
python backend/scripts/provision_admin.py --email admin@example.com --name "ConnectVee Admin"
```
Rotating the password automatically revokes all active sessions for that admin.

## 4. Migrating Existing Local Data to PostgreSQL

```powershell
$env:DATABASE_URL="postgresql://..."
python backend/scripts/migrate_sqlite_to_postgres.py --sqlite backend/meetings.db --schedules ai-services/assistant/scheduled_meetings.json
```
- Safe to re-run (`ON CONFLICT DO NOTHING`).
- Preserves primary keys and advances PostgreSQL sequences (`setval`).
- Does not copy active `admin_sessions` (admins sign in fresh).

## 5. Health Check & Monitoring

`GET /health` returns HTTP `200` (or `503` if the database is unreachable) with non-sensitive metadata:
```json
{
  "status": "healthy",
  "platform_db": "postgresql",
  "recordings_storage": "s3",
  "recordings_persistent": true,
  "active_rooms_mode": "in-memory-single-worker",
  "active_rooms": 0
}
```

### Analytics Migration v3, Retention & Rollback
- On startup, PostgreSQL automatically applies **migration v3** (`analytics_meta`, `analytics_events`, `monitoring_errors`, and UTC-ordered indexes) inside a single transaction; local SQLite creates the same tables idempotently in `backend/models/db.py`.
- Request-level analytics and error writes run in a safe post-response background task so DB slowness never delays API responses.
- Firebase Admin SDK credentials (`GOOGLE_APPLICATION_CREDENTIALS` or `FIREBASE_SERVICE_ACCOUNT_JSON`) are required for live registered-user totals; when unavailable, the Admin UI reports `"Unavailable"` rather than zero.
- Retention cleanup is available via admin-only `POST /admin/analytics/cleanup` (defaults: 180 days events, 90 days errors).
- Reversible rollback (removes **only** analytics tables and migration v3): `backend/scripts/migrate_analytics_down.sql`.

## 6. Free-Tier Limits & Upgrade Triggers

| Service | Free Tier Limit / Behavior | What Happens When Hit / Idle |
| --- | --- | --- |
| **Neon PostgreSQL** | ~0.5 GB storage, serverless compute (~100 CU-hrs/mo) | Scales to zero when idle; auto-wakes in ~0.5–1.5s. Upgrade when storage approaches 500 MB or high steady concurrency. |
| **Render Free Web Services** | Sleeps after ~15 min idle; ephemeral disk | ~30–60s cold start on first request after idle; disk resets on deploy. Upgrade for always-on uptime / zero cold starts. |
| **Cloudflare R2** | 10 GB storage/mo, zero egress fees | Durable recording storage; upgrade only beyond 10 GB or heavy write ops. |
| **Vercel Hobby** | Generous bandwidth for SPAs/SSRs | Subject to commercial-use terms and serverless function limits. |
| **Brevo Free Email** | Daily transactional email cap | Invites / feedback alerts fail with honest error status once daily quota is exhausted. |
| **Convex / Liveblocks** | Free developer quotas | Monitor document & collaboration session limits in dashboards. |
| **WebRTC Mesh (`active_rooms`)** | Single worker, peer-to-peer mesh (~10 participants max) | Client CPU/bandwidth rises quadratically above ~8–10 users; horizontal scaling requires Redis signaling + SFU (e.g. LiveKit). |

## 7. Backup & Recovery Procedure

1. **Neon PostgreSQL:** Use Neon's built-in point-in-time restore (branching) plus periodic `pg_dump "$DATABASE_URL" > backup.sql` stored offline securely.
2. **Cloudflare R2:** Enable bucket versioning or periodic mirror sync (`rclone`) to a secondary bucket if recordings are business-critical.
3. **Recovery drill:** Restore `backup.sql` into a disposable Neon branch, point a staging backend at it, verify `/health`, `/meetings`, and `/admin/feedback/stats`.
