"""Small wrapper around the Supabase Auth Admin + Storage REST APIs.
Uses the service-role key, so it must only ever run on the backend."""
import secrets
import string
import uuid

import httpx
from fastapi import HTTPException

from app.core.config import settings


def _headers() -> dict:
    if not settings.supabase_url or not settings.supabase_service_role_key:
        raise HTTPException(500, "SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are not set on the backend")
    key = settings.supabase_service_role_key
    return {"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "application/json"}


def _base() -> str:
    return settings.supabase_url.rstrip("/")


def _error(resp: httpx.Response) -> str:
    try:
        data = resp.json()
        return data.get("msg") or data.get("message") or data.get("error_description") or data.get("error") or resp.text
    except ValueError:
        return resp.text


def generate_password(length: int = 10) -> str:
    """Readable temporary password (no 0/O/1/l/I), always has a letter and a digit."""
    letters = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ"
    digits = "23456789"
    while True:
        pw = "".join(secrets.choice(letters + digits) for _ in range(length))
        if any(c in digits for c in pw) and any(c in letters for c in pw):
            return pw


# ── Auth users ────────────────────────────────────────────────

async def create_auth_user(email: str, password: str, full_name: str) -> str:
    """Create a confirmed Supabase Auth user and return its id."""
    async with httpx.AsyncClient(timeout=15) as c:
        resp = await c.post(
            f"{_base()}/auth/v1/admin/users",
            headers=_headers(),
            json={"email": email, "password": password, "email_confirm": True,
                  "user_metadata": {"full_name": full_name}},
        )
    if resp.status_code not in (200, 201):
        raise HTTPException(400, f"Could not create login: {_error(resp)}")
    return resp.json()["id"]


async def set_auth_password(auth_user_id: str, password: str) -> None:
    async with httpx.AsyncClient(timeout=15) as c:
        resp = await c.put(
            f"{_base()}/auth/v1/admin/users/{auth_user_id}",
            headers=_headers(),
            json={"password": password},
        )
    if resp.status_code != 200:
        raise HTTPException(400, f"Could not set password: {_error(resp)}")


async def delete_auth_user(auth_user_id: str) -> None:
    """Remove a Supabase Auth user (used when a self-registration is rejected)."""
    async with httpx.AsyncClient(timeout=15) as c:
        resp = await c.delete(f"{_base()}/auth/v1/admin/users/{auth_user_id}", headers=_headers())
    if resp.status_code not in (200, 204, 404):
        raise HTTPException(400, f"Could not remove login: {_error(resp)}")


# ── Storage ───────────────────────────────────────────────────

BUCKETS = {
    # kind       -> bucket name (both public, created in migration 009)
    "gallery":   "public-photos",   # gallery photos
    "thumbnail": "public-photos",   # monthly word / sermon thumbnails
    "video":     "church-videos",   # monthly word & prayer / sermon videos
    "member_photo": "public-photos",  # member profile photos (shown only once approved)
}

IMAGE_EXTS = {"jpg", "jpeg", "png", "webp", "heic", "heif"}


async def sign_upload(kind: str, filename: str, folder: str | None = None) -> dict:
    """Create a one-time signed upload URL so the browser can upload the file
    straight to Supabase Storage (large videos never pass through this API).
    `folder` overrides the default folder (the kind), e.g. members/<id>."""
    bucket = BUCKETS.get(kind)
    if not bucket:
        raise HTTPException(422, f"Unknown upload kind: {kind}")
    ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else "bin"
    ext = "".join(ch for ch in ext if ch in string.ascii_lowercase + string.digits)[:8] or "bin"
    if kind == "member_photo" and ext not in IMAGE_EXTS:
        raise HTTPException(422, "Please upload a JPG, PNG or WEBP image.")
    path = f"{folder or kind}/{uuid.uuid4().hex}.{ext}"

    async with httpx.AsyncClient(timeout=15) as c:
        resp = await c.post(f"{_base()}/storage/v1/object/upload/sign/{bucket}/{path}", headers=_headers())
    if resp.status_code != 200:
        raise HTTPException(400, f"Could not prepare upload: {_error(resp)}")

    signed = resp.json()["url"]  # "/object/upload/sign/<bucket>/<path>?token=..."
    token = signed.split("token=", 1)[1]
    return {
        "bucket": bucket,
        "path": path,
        "token": token,
        "public_url": f"{_base()}/storage/v1/object/public/{bucket}/{path}",
    }


def public_url(bucket: str, path: str) -> str:
    return f"{_base()}/storage/v1/object/public/{bucket}/{path}"
