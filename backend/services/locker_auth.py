import os
from functools import lru_cache
from pathlib import Path

from dotenv import load_dotenv
from fastapi import HTTPException, Request

# Ensure backend/.env is loaded even if this module is imported before config.py
load_dotenv(Path(__file__).resolve().parents[1] / ".env")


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


@lru_cache
def firebase_app():
    import firebase_admin

    project = _firebase_project_id()
    try:
        return firebase_admin.get_app("locker")
    except ValueError:
        return firebase_admin.initialize_app(options={"projectId": project}, name="locker")


@lru_cache(maxsize=1)
def _probe_adc():
    from pathlib import Path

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
    if os.getenv("GOOGLE_APPLICATION_CREDENTIALS"):
        return True
    return _probe_adc()


def _prevalidate_firebase_jwt(token: str, project: str) -> None:
    import base64
    import json
    import time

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

    # Prefer full Firebase Admin SDK (with revocation check) when installed and ADC is available.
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


def bearer_token(request: Request):
    scheme, _, token = request.headers.get("authorization", "").partition(" ")
    return token if scheme.lower() == "bearer" else ""


def locker_uid(request: Request):
    return verify_token(bearer_token(request))["uid"]


def media_uid(request: Request):
    # A supplied Authorization header takes precedence even when malformed.
    token = (bearer_token(request) if "authorization" in request.headers
             else request.cookies.get("connectvee_locker_media"))
    return verify_token(token)["uid"]
