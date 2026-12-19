import base64
import hashlib
import hmac
import json
import os
import secrets
import time
from functools import lru_cache
from pathlib import Path

from dotenv import load_dotenv
from fastapi import HTTPException, Request

# Ensure backend/.env is loaded even if this module is imported before config.py
load_dotenv(Path(__file__).resolve().parents[1] / ".env")

_PROCESS_TICKET_SECRET = secrets.token_bytes(32)
_WARNED_EPHEMERAL_TICKET_SECRET = False
_MEDIA_TICKET_PREFIX = "v1"
_MIN_TICKET_SECRET_LEN = 16


def _firebase_project_id() -> str:
    raw = (os.getenv("FIREBASE_PROJECT_ID") or "").strip().strip('"').strip("'")
    return raw or "connectvee-b0bd1"


def require_live_firebase():
    if os.getenv("FIREBASE_AUTH_EMULATOR_HOST"):
        raise HTTPException(503, "The Locker requires live Firebase authentication")


@lru_cache
def _cert_request():
    from google.auth.transport import requests as google_requests

    return google_requests.Request()


def _service_account_info_from_env() -> dict | None:
    raw = (os.getenv("FIREBASE_SERVICE_ACCOUNT_JSON") or "").strip()
    if not raw:
        return None
    try:
        parsed = json.loads(raw)
        if not isinstance(parsed, dict) or not parsed.get("private_key") or not parsed.get("client_email"):
            print("[locker_auth] FIREBASE_SERVICE_ACCOUNT_JSON is missing required service-account fields.")
            return None
        return parsed
    except Exception:
        print("[locker_auth] FIREBASE_SERVICE_ACCOUNT_JSON could not be parsed as valid JSON.")
        return None


def _service_account_file_from_env() -> Path | None:
    raw = (os.getenv("GOOGLE_APPLICATION_CREDENTIALS") or "").strip().strip('"').strip("'")
    if not raw:
        return None
    path = Path(raw)
    if path.is_file():
        return path
    print("[locker_auth] GOOGLE_APPLICATION_CREDENTIALS path does not exist or is not a file.")
    return None


@lru_cache
def firebase_app():
    import firebase_admin
    from firebase_admin import credentials

    project = _firebase_project_id()
    try:
        return firebase_admin.get_app("locker")
    except ValueError:
        sa_info = _service_account_info_from_env()
        if sa_info is not None:
            cred = credentials.Certificate(sa_info)
            return firebase_admin.initialize_app(
                cred,
                options={"projectId": sa_info.get("project_id") or project},
                name="locker",
            )
        sa_file = _service_account_file_from_env()
        if sa_file is not None:
            cred = credentials.Certificate(str(sa_file))
            return firebase_admin.initialize_app(
                cred,
                options={"projectId": project},
                name="locker",
            )
        return firebase_admin.initialize_app(options={"projectId": project}, name="locker")


@lru_cache(maxsize=1)
def _probe_adc():
    # Avoid probing the GCE metadata server (~3.9s stall per request) on local machines
    # when neither gcloud ADC credentials nor GCP runtime env markers are present.
    adc_candidates = [
        Path.home() / ".config" / "gcloud" / "application_default_credentials.json",
    ]
    if os.getenv("APPDATA"):
        adc_candidates.append(
            Path(os.environ["APPDATA"]) / "gcloud" / "application_default_credentials.json"
        )
    has_gcp_env = any(
        os.getenv(k)
        for k in ("K_SERVICE", "GAE_ENV", "GCE_METADATA_HOST", "GOOGLE_CLOUD_PROJECT")
    )
    if not has_gcp_env and not any(path.is_file() for path in adc_candidates):
        return False
    try:
        import google.auth

        creds, _ = google.auth.default()
        return creds is not None
    except Exception:
        return False


def _has_adc():
    if _service_account_info_from_env() is not None:
        return True
    if _service_account_file_from_env() is not None:
        return True
    return _probe_adc()


def _prevalidate_firebase_jwt(token: str, project: str) -> None:
    parts = token.split(".")
    if len(parts) != 3 or any(not p for p in parts):
        raise HTTPException(401, "Invalid or expired Firebase ID token")
    try:
        def _decode_part(segment: str):
            padded = segment + "=" * (-len(segment) % 4)
            return json.loads(base64.urlsafe_b64decode(padded.encode("ascii")))

        header = _decode_part(parts[0])
        payload = _decode_part(parts[1])
    except Exception:
        raise HTTPException(401, "Invalid or expired Firebase ID token") from None

    if not isinstance(header, dict) or not isinstance(payload, dict):
        raise HTTPException(401, "Invalid or expired Firebase ID token")
    if header.get("alg") != "RS256" or not isinstance(header.get("kid"), str) or not header.get("kid"):
        raise HTTPException(401, "Invalid or expired Firebase ID token")
    if payload.get("aud") != project or payload.get("iss") != f"https://securetoken.google.com/{project}":
        print(f"[locker_auth] Firebase project mismatch: token aud={payload.get('aud')!r}, expected={project!r}")
        raise HTTPException(401, "Firebase token belongs to another project or session; sign in again")
    exp = payload.get("exp")
    if not isinstance(exp, (int, float)) or exp <= time.time() - 60:
        raise HTTPException(401, "Invalid or expired Firebase ID token")


def verify_token(token):
    if not token or len(token) > 8192 or token.count(".") != 2:
        raise HTTPException(401, "A Firebase ID token is required")
    require_live_firebase()
    project = _firebase_project_id()
    _prevalidate_firebase_jwt(token, project)

    # Prefer full Firebase Admin SDK (with revocation check) when installed and credentials are available.
    if _has_adc():
        try:
            from firebase_admin import auth

            claims = auth.verify_id_token(token, app=firebase_app(), check_revoked=True, clock_skew_seconds=60)
            if claims.get("email_verified") is False:
                raise HTTPException(403, "Email verification required. Verify your email before continuing.")
            return claims
        except HTTPException:
            raise
        except ImportError:
            pass
        except Exception as exc:
            name = type(exc).__name__
            if name in {
                "InvalidIdTokenError",
                "ExpiredIdTokenError",
                "RevokedIdTokenError",
                "UserDisabledError",
                "UserNotFoundError",
                "ValueError",
            }:
                raise HTTPException(401, "Invalid or expired Firebase ID token") from None
            # Fall back cleanly if ADC cannot check revocation in this environment.

    try:
        from google.auth import exceptions as google_exceptions
        from google.oauth2 import id_token as google_id_token

        claims = google_id_token.verify_firebase_token(
            token,
            _cert_request(),
            audience=project,
            clock_skew_in_seconds=60,
        )
        expected_issuer = f"https://securetoken.google.com/{project}"
        if not isinstance(claims, dict) or claims.get("iss") != expected_issuer:
            raise HTTPException(401, "Invalid Firebase token issuer")
        if claims.get("email_verified") is False:
            raise HTTPException(403, "Email verification required. Verify your email before continuing.")
        uid = claims.get("uid") or claims.get("user_id") or claims.get("sub")
        if not isinstance(uid, str) or not uid:
            raise HTTPException(401, "Invalid Firebase token identity")
        claims["uid"] = uid
        return claims
    except HTTPException:
        raise
    except google_exceptions.TransportError:
        raise HTTPException(503, "Firebase public key verification is unavailable") from None
    except (ValueError, google_exceptions.GoogleAuthError):
        raise HTTPException(401, "Invalid or expired Firebase ID token") from None
    except Exception:
        raise HTTPException(503, "Firebase identity verification is unavailable") from None


def _media_ticket_secret() -> bytes:
    global _WARNED_EPHEMERAL_TICKET_SECRET
    raw = (os.getenv("LOCKER_MEDIA_TICKET_SECRET") or "").strip()
    if raw:
        if len(raw) < _MIN_TICKET_SECRET_LEN:
            raise HTTPException(
                503,
                f"LOCKER_MEDIA_TICKET_SECRET must be at least {_MIN_TICKET_SECRET_LEN} characters",
            )
        return raw.encode("utf-8")
    if not _WARNED_EPHEMERAL_TICKET_SECRET:
        _WARNED_EPHEMERAL_TICKET_SECRET = True
        print(
            "[locker_auth] WARNING: LOCKER_MEDIA_TICKET_SECRET is not set; "
            "using an ephemeral per-process signing key. Playback tickets will invalidate on restart."
        )
    return _PROCESS_TICKET_SECRET


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(segment: str) -> bytes:
    padded = segment + "=" * (-len(segment) % 4)
    return base64.urlsafe_b64decode(padded.encode("ascii"))


def _default_media_ticket_ttl() -> int:
    raw = os.getenv("LOCKER_MEDIA_TICKET_TTL_SECONDS", "").strip()
    try:
        ttl = int(raw) if raw else 300
    except ValueError:
        ttl = 300
    return max(30, min(3600, ttl))


def issue_media_ticket(
    uid: str,
    filename: str,
    meeting_id: int | None = None,
    ttl_seconds: int | None = None,
) -> dict:
    """Issue a short-lived HMAC-SHA256 signed playback ticket bound to user and media filename."""
    if not isinstance(uid, str) or not uid:
        raise HTTPException(401, "Authenticated user is required for media playback")
    if not isinstance(filename, str) or not filename:
        raise HTTPException(404, "Recording not found")

    ttl = _default_media_ticket_ttl() if ttl_seconds is None else max(30, min(3600, int(ttl_seconds)))
    now = int(time.time())
    exp = now + ttl
    payload = {
        "uid": uid,
        "res": filename,
        "iat": now,
        "exp": exp,
        "jti": secrets.token_hex(8),
    }
    if meeting_id is not None:
        payload["mid"] = int(meeting_id)

    payload_b64 = _b64url_encode(json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8"))
    signing_input = f"{_MEDIA_TICKET_PREFIX}.{payload_b64}".encode("ascii")
    sig_b64 = _b64url_encode(hmac.new(_media_ticket_secret(), signing_input, hashlib.sha256).digest())
    return {
        "ticket": f"{_MEDIA_TICKET_PREFIX}.{payload_b64}.{sig_b64}",
        "filename": filename,
        "expires_at": exp,
        "expires_in": ttl,
    }


def verify_media_ticket(ticket: str, expected_filename: str) -> str:
    """Validate a signed playback ticket and verify it matches the requested media filename."""
    if not isinstance(ticket, str) or not ticket or len(ticket) > 2048:
        raise HTTPException(401, "A valid playback ticket is required")
    if not isinstance(expected_filename, str) or not expected_filename:
        raise HTTPException(404, "Recording not found")

    parts = ticket.split(".")
    if len(parts) != 3 or parts[0] != _MEDIA_TICKET_PREFIX or not parts[1] or not parts[2]:
        raise HTTPException(401, "Invalid playback ticket")

    signing_input = f"{parts[0]}.{parts[1]}".encode("ascii", errors="ignore")
    expected_sig = _b64url_encode(
        hmac.new(_media_ticket_secret(), signing_input, hashlib.sha256).digest()
    )
    if not hmac.compare_digest(expected_sig, parts[2]):
        raise HTTPException(401, "Invalid playback ticket")

    try:
        payload = json.loads(_b64url_decode(parts[1]).decode("utf-8"))
    except Exception:
        raise HTTPException(401, "Invalid playback ticket") from None

    if not isinstance(payload, dict):
        raise HTTPException(401, "Invalid playback ticket")

    uid = payload.get("uid")
    res = payload.get("res")
    iat = payload.get("iat")
    exp = payload.get("exp")
    if (
        not isinstance(uid, str)
        or not uid
        or not isinstance(res, str)
        or not res
        or not isinstance(iat, (int, float))
        or not isinstance(exp, (int, float))
    ):
        raise HTTPException(401, "Invalid playback ticket")

    now = time.time()
    if iat > now + 30 or exp <= now:
        raise HTTPException(401, "Playback ticket has expired")
    if not hmac.compare_digest(res.encode("utf-8"), expected_filename.encode("utf-8")):
        raise HTTPException(403, "Playback ticket is not valid for this recording")

    return uid


def bearer_token(request: Request):
    scheme, _, token = request.headers.get("authorization", "").partition(" ")
    return token if scheme.lower() == "bearer" else ""


def locker_uid(request: Request):
    return verify_token(bearer_token(request))["uid"]


def media_uid(request: Request, filename: str = ""):
    # A supplied Authorization header takes precedence even when malformed.
    if "authorization" in request.headers:
        return verify_token(bearer_token(request))["uid"]
    if "ticket" in request.query_params:
        return verify_media_ticket(request.query_params.get("ticket", ""), filename)
    raise HTTPException(401, "A playback ticket or Firebase ID token is required")
