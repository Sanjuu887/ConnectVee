# ConnectVee setup

Use the [README](README.md) to install and launch the active workspace.
See the [development guide](docs/DEVELOPMENT_GUIDE.md) for service setup,
existing data, configuration and troubleshooting.

## Firebase-backed Meeting Locker

Configure the FastAPI backend with the same Firebase project as the portal (`FIREBASE_PROJECT_ID`, defaulting to `connectvee-final`).
The backend verifies Firebase RS256 ID tokens cryptographically via `google-auth` (`google.oauth2.id_token.verify_firebase_token`) so meeting creation and Smart Locker work cleanly in local development even when `firebase-admin` / service-account credentials are not configured. When `firebase-admin` and `GOOGLE_APPLICATION_CREDENTIALS` (an absolute path to a service-account JSON kept outside the repository) are configured — or workload identity in production — the backend additionally enforces `check_revoked=True`.

Open the meeting or Locker from the signed-in portal to initialize the tab's
Locker session. Browser video playback uses short-lived signed playback tickets
issued by `POST /locker/media-session` and passed as `?ticket=...` on
`/video/{filename}`, bound to the authenticated user and recording (with HTTP
byte-range seeking preserved). Configure `LOCKER_MEDIA_TICKET_SECRET` (at least
32 characters in production) and optional `LOCKER_MEDIA_TICKET_TTL_SECONDS` on
the backend. Serve the portal, meeting app, and backend over HTTPS outside
localhost; `LOCKER_SECURE_COOKIE=1` is retained only for clearing legacy
cookies (`LOCKER_SECURE_COOKIE=0` if needed on local HTTP).

A sharing recipient can copy their Locker account UID from their own Locker.
The owner grants and revokes view access in the meeting detail page. Grants
allow transcript, summary and recording reads. The owner retains sharing,
summary regeneration and deletion. Revocation applies to new requests and
cannot remove downloaded or buffered bytes. Existing rows with no trusted
Firebase owner stay in the database and are hidden. No automatic owner claim
runs during migration.

For the two-account regression, sign in as two distinct Firebase users and
provide fresh ID tokens to the smoke test through `LOCKER_TEST_OWNER_TOKEN` and
`LOCKER_TEST_RECIPIENT_TOKEN` in a private process environment with ADC configured.
Run `python -B tests/integration/run_backend_smoke.py`
from the repository root. Without both tokens it runs rejection and database
policy checks and explicitly skips the live Firebase flow.
