"""Dual-mode recording storage: local filesystem (dev) or S3-compatible / Cloudflare R2 (prod).

Uses standard AWS Signature Version 4 with stdlib hmac/hashlib + httpx (zero extra dependencies).
Never logs secret keys or signed URLs.

Supported environment variables (either R2_* or S3_* prefix):
- RECORDING_STORAGE_BACKEND: "s3" | "r2" | "local" (auto-selects "s3" if bucket+endpoint+keys are set)
- R2_ENDPOINT_URL / S3_ENDPOINT_URL   (e.g. https://<account_id>.r2.cloudflarestorage.com)
- R2_BUCKET / S3_BUCKET
- R2_ACCESS_KEY_ID / S3_ACCESS_KEY_ID
- R2_SECRET_ACCESS_KEY / S3_SECRET_ACCESS_KEY
- R2_REGION / S3_REGION               (defaults to "auto" for R2, "us-east-1" otherwise)
"""

from __future__ import annotations

import hashlib
import hmac
import os
import uuid
from datetime import datetime, timezone
from pathlib import Path, PureWindowsPath
from typing import Iterator, Optional
from urllib.parse import quote, urlsplit

import httpx
from fastapi import HTTPException, UploadFile
from fastapi.responses import FileResponse, Response, StreamingResponse

from config import IS_PRODUCTION, MAX_UPLOAD_BYTES, UPLOAD_FOLDER


class RecordingStorageError(RuntimeError):
    """Raised when durable object storage cannot complete an operation."""


def _env_first(*names: str, default: str = "") -> str:
    for name in names:
        raw = (os.getenv(name) or "").strip().strip('"').strip("'")
        if raw:
            return raw
    return default


def _safe_filename(filename: str) -> Optional[str]:
    if not filename or filename in (".", "..") or "/" in filename or "\\" in filename or ":" in filename:
        return None
    return filename


def _hmac_sha256(key: bytes, msg: str) -> bytes:
    return hmac.new(key, msg.encode("utf-8"), hashlib.sha256).digest()


def _sigv4_headers(
    *,
    method: str,
    endpoint_url: str,
    bucket: str,
    key: str,
    region: str,
    access_key: str,
    secret_key: str,
    payload_hash: str,
    extra_headers: Optional[dict[str, str]] = None,
) -> tuple[str, dict[str, str]]:
    parsed = urlsplit(endpoint_url.rstrip("/"))
    scheme = parsed.scheme or "https"
    host = parsed.netloc
    encoded_bucket = quote(bucket, safe="")
    encoded_key = quote(key.lstrip("/"), safe="/-_.~")
    canonical_uri = f"/{encoded_bucket}/{encoded_key}"
    url = f"{scheme}://{host}{canonical_uri}"

    now = datetime.now(timezone.utc)
    amz_date = now.strftime("%Y%m%dT%H%M%SZ")
    date_stamp = now.strftime("%Y%m%d")

    headers = {
        "host": host,
        "x-amz-date": amz_date,
        "x-amz-content-sha256": payload_hash,
    }
    if extra_headers:
        for k, v in extra_headers.items():
            if v is not None:
                headers[k.lower()] = str(v)

    sorted_keys = sorted(headers.keys())
    canonical_headers = "".join(f"{k}:{headers[k].strip()}\n" for k in sorted_keys)
    signed_headers = ";".join(sorted_keys)

    canonical_request = "\n".join(
        [method.upper(), canonical_uri, "", canonical_headers, signed_headers, payload_hash]
    )
    credential_scope = f"{date_stamp}/{region}/s3/aws4_request"
    string_to_sign = "\n".join(
        [
            "AWS4-HMAC-SHA256",
            amz_date,
            credential_scope,
            hashlib.sha256(canonical_request.encode("utf-8")).hexdigest(),
        ]
    )

    k_date = _hmac_sha256(("AWS4" + secret_key).encode("utf-8"), date_stamp)
    k_region = _hmac_sha256(k_date, region)
    k_service = _hmac_sha256(k_region, "s3")
    k_signing = _hmac_sha256(k_service, "aws4_request")
    signature = hmac.new(k_signing, string_to_sign.encode("utf-8"), hashlib.sha256).hexdigest()

    auth_header = (
        f"AWS4-HMAC-SHA256 Credential={access_key}/{credential_scope}, "
        f"SignedHeaders={signed_headers}, Signature={signature}"
    )
    req_headers = {k: v for k, v in headers.items() if k != "host"}
    req_headers["Authorization"] = auth_header
    return url, req_headers


class LocalRecordingStorage:
    """Local filesystem recording storage (default for dev/tests)."""

    backend = "local"

    def __init__(self, folder: str = UPLOAD_FOLDER) -> None:
        self.folder = folder
        os.makedirs(self.folder, exist_ok=True)

    def path_for(self, filename: str) -> Optional[Path]:
        safe = _safe_filename(filename)
        if not safe:
            return None
        root = Path(self.folder).resolve()
        path = root / safe
        return path if path.resolve().parent == root and not path.is_symlink() else None

    def save_upload(self, uploaded_file: UploadFile, max_bytes: int = MAX_UPLOAD_BYTES) -> tuple[str, str]:
        os.makedirs(self.folder, exist_ok=True)
        file_id = str(uuid.uuid4())
        extension = PureWindowsPath(uploaded_file.filename or "").suffix.lower()
        filename = file_id + (".mp4" if extension == ".mp4" else ".webm")
        filepath = os.path.join(self.folder, filename)
        chunk_size = 1024 * 1024
        total = 0
        try:
            with open(filepath, "wb") as out_f:
                while True:
                    chunk = uploaded_file.file.read(chunk_size)
                    if not chunk:
                        break
                    total += len(chunk)
                    if total > max_bytes:
                        raise HTTPException(
                            status_code=413,
                            detail=f"Recording exceeds the maximum upload size of {max_bytes // (1024 * 1024)} MB.",
                        )
                    out_f.write(chunk)
        except Exception:
            Path(filepath).unlink(missing_ok=True)
            raise
        finally:
            try:
                uploaded_file.file.close()
            except Exception:
                pass
        return filename, filepath

    def exists(self, filename: str) -> bool:
        path = self.path_for(filename)
        return bool(path and path.is_file())

    def read_local_path_for_transcription(self, filename: str) -> Optional[tuple[Path, bool]]:
        path = self.path_for(filename)
        if path and path.is_file():
            return (path, False)
        return None

    def delete(self, filename: str) -> None:
        path = self.path_for(filename)
        if not path:
            return
        os.remove(path)

    def stream_response(self, filename: str, *, method: str = "GET", range_header: str = "") -> Response:
        path = self.path_for(filename)
        if not path or not path.is_file():
            return Response(status_code=404)
        media_type = "video/mp4" if filename.lower().endswith(".mp4") else "video/webm"
        return FileResponse(path, media_type=media_type, headers={"Cache-Control": "private, no-store"})

    def storage_info(self) -> dict:
        custom_dir = bool(os.getenv("BACKEND_DATA_DIR", "").strip()) or bool(os.getenv("UPLOAD_FOLDER", "").strip())
        persistent = custom_dir or not IS_PRODUCTION
        return {
            "backend": "local",
            "persistent": persistent,
            "note": (
                "Recordings stored on mounted local disk."
                if (IS_PRODUCTION and custom_dir)
                else (
                    "Warning: recordings are stored on Render Free ephemeral disk. Configure Cloudflare R2 / S3 env vars for durable video storage."
                    if IS_PRODUCTION
                    else "Local filesystem uploads/ directory (development mode)."
                )
            ),
        }


class S3RecordingStorage:
    """S3-compatible / Cloudflare R2 durable recording storage using SigV4."""

    backend = "s3"

    def __init__(
        self,
        *,
        endpoint_url: str,
        bucket: str,
        access_key: str,
        secret_key: str,
        region: str = "auto",
        prefix: str = "recordings",
    ) -> None:
        self.endpoint_url = endpoint_url.rstrip("/")
        self.bucket = bucket
        self.access_key = access_key
        self.secret_key = secret_key
        self.region = region or "auto"
        self.prefix = prefix.strip("/") or "recordings"

    def _object_key(self, filename: str) -> str:
        safe = _safe_filename(filename)
        if not safe:
            raise HTTPException(404, "Recording not found")
        return f"{self.prefix}/{safe}"

    def _signed(self, method: str, filename: str, payload_hash: str = "UNSIGNED-PAYLOAD", extra_headers=None):
        return _sigv4_headers(
            method=method,
            endpoint_url=self.endpoint_url,
            bucket=self.bucket,
            key=self._object_key(filename),
            region=self.region,
            access_key=self.access_key,
            secret_key=self.secret_key,
            payload_hash=payload_hash,
            extra_headers=extra_headers,
        )

    def save_upload(self, uploaded_file: UploadFile, max_bytes: int = MAX_UPLOAD_BYTES) -> tuple[str, str]:
        # Spool safely to local temp file first to enforce exact size limit & compute SHA-256.
        local_tmp = LocalRecordingStorage(UPLOAD_FOLDER)
        filename, tmp_path = local_tmp.save_upload(uploaded_file, max_bytes=max_bytes)
        media_type = "video/mp4" if filename.lower().endswith(".mp4") else "video/webm"
        try:
            digest = hashlib.sha256()
            size = 0
            with open(tmp_path, "rb") as f:
                while chunk := f.read(1024 * 1024):
                    digest.update(chunk)
                    size += len(chunk)
            payload_hash = digest.hexdigest()
            url, headers = self._signed(
                "PUT",
                filename,
                payload_hash=payload_hash,
                extra_headers={"content-type": media_type, "content-length": str(size)},
            )
            with open(tmp_path, "rb") as f:
                resp = httpx.put(url, headers=headers, content=f.read(), timeout=120.0)
            if resp.status_code not in (200, 201, 204):
                raise RecordingStorageError(f"Object storage PUT failed ({resp.status_code}).")
            return filename, tmp_path
        except HTTPException:
            Path(tmp_path).unlink(missing_ok=True)
            raise
        except Exception as exc:
            Path(tmp_path).unlink(missing_ok=True)
            print(f"[recording_storage] S3 upload error: {type(exc).__name__}")
            raise HTTPException(502, "Durable recording storage unavailable. Please retry.") from None

    def exists(self, filename: str) -> bool:
        try:
            url, headers = self._signed("HEAD", filename, payload_hash=hashlib.sha256(b"").hexdigest())
            resp = httpx.head(url, headers=headers, timeout=15.0)
            return resp.status_code == 200
        except Exception:
            return False

    def read_local_path_for_transcription(self, filename: str) -> Optional[tuple[Path, bool]]:
        safe = _safe_filename(filename)
        if not safe:
            return None
        tmp_path = Path(UPLOAD_FOLDER) / f".tmp-{uuid.uuid4().hex}-{safe}"
        os.makedirs(UPLOAD_FOLDER, exist_ok=True)
        try:
            url, headers = self._signed("GET", safe, payload_hash=hashlib.sha256(b"").hexdigest())
            with httpx.stream("GET", url, headers=headers, timeout=60.0) as resp:
                if resp.status_code != 200:
                    return None
                with open(tmp_path, "wb") as out:
                    for chunk in resp.iter_bytes(256 * 1024):
                        out.write(chunk)
            return (tmp_path, True)
        except Exception:
            tmp_path.unlink(missing_ok=True)
            return None

    def delete(self, filename: str) -> None:
        url, headers = self._signed("DELETE", filename, payload_hash=hashlib.sha256(b"").hexdigest())
        resp = httpx.delete(url, headers=headers, timeout=20.0)
        if resp.status_code not in (200, 204, 404):
            raise RecordingStorageError(f"Object storage DELETE failed ({resp.status_code}).")

    def stream_response(self, filename: str, *, method: str = "GET", range_header: str = "") -> Response:
        extra = {"range": range_header} if range_header else None
        url, headers = self._signed(method.upper(), filename, payload_hash=hashlib.sha256(b"").hexdigest(), extra_headers=extra)
        media_type = "video/mp4" if filename.lower().endswith(".mp4") else "video/webm"
        base_headers = {"Cache-Control": "private, no-store", "Accept-Ranges": "bytes"}

        if method.upper() == "HEAD":
            resp = httpx.head(url, headers=headers, timeout=20.0)
            if resp.status_code == 404:
                return Response(status_code=404)
            if resp.status_code not in (200, 206):
                return Response(status_code=502)
            for h in ("content-length", "content-range"):
                if h in resp.headers:
                    base_headers[h.title()] = resp.headers[h]
            return Response(status_code=resp.status_code, media_type=media_type, headers=base_headers)

        client = httpx.Client(timeout=httpx.Timeout(30.0, read=120.0))
        req = client.build_request("GET", url, headers=headers)
        resp = client.send(req, stream=True)
        if resp.status_code == 404:
            resp.close()
            client.close()
            return Response(status_code=404)
        if resp.status_code == 416:
            resp.close()
            client.close()
            return Response(status_code=416, headers=base_headers)
        if resp.status_code not in (200, 206):
            resp.close()
            client.close()
            return Response(status_code=502)

        for h in ("content-length", "content-range"):
            if h in resp.headers:
                base_headers[h.title()] = resp.headers[h]

        def body_iter() -> Iterator[bytes]:
            try:
                for chunk in resp.iter_bytes(256 * 1024):
                    yield chunk
            finally:
                resp.close()
                client.close()

        return StreamingResponse(
            body_iter(),
            status_code=resp.status_code,
            media_type=media_type,
            headers=base_headers,
        )

    def storage_info(self) -> dict:
        return {
            "backend": "s3",
            "persistent": True,
            "note": f"Durable S3-compatible object storage active (bucket={self.bucket}).",
        }


def create_recording_storage():
    explicit = _env_first("RECORDING_STORAGE_BACKEND").lower()
    endpoint = _env_first("R2_ENDPOINT_URL", "S3_ENDPOINT_URL")
    bucket = _env_first("R2_BUCKET", "S3_BUCKET")
    access_key = _env_first("R2_ACCESS_KEY_ID", "S3_ACCESS_KEY_ID")
    secret_key = _env_first("R2_SECRET_ACCESS_KEY", "S3_SECRET_ACCESS_KEY")
    region = _env_first("R2_REGION", "S3_REGION", default="auto")
    prefix = _env_first("RECORDING_STORAGE_PREFIX", default="recordings")

    wants_s3 = explicit in ("s3", "r2") or (not explicit and all((endpoint, bucket, access_key, secret_key)))
    if wants_s3:
        if not all((endpoint, bucket, access_key, secret_key)):
            raise RuntimeError(
                "RECORDING_STORAGE_BACKEND=s3 requires endpoint URL, bucket, access key, and secret key."
            )
        return S3RecordingStorage(
            endpoint_url=endpoint,
            bucket=bucket,
            access_key=access_key,
            secret_key=secret_key,
            region=region,
            prefix=prefix,
        )
    return LocalRecordingStorage(UPLOAD_FOLDER)


recording_storage = create_recording_storage()
