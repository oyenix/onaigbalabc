"""
Extended member admin routes:
  POST /api/admin/members/invite      — create member + send Supabase invite email
  PATCH /api/admin/members/{id}/role  — assign a role to a member's linked profile
  GET  /api/admin/roles               — list all roles
  POST /api/admin/members/{id}/login  — create (or reset) a login with a generated password
"""
from __future__ import annotations

from uuid import UUID

import httpx
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, EmailStr, Field

from app.api.deps import require
from app.core.config import settings
from app.core.db import get_conn
from app.services import supabase_admin as sb
from app.services.audit import audit

# No prefix here — main.py mounts this at /api
router = APIRouter()

SUPABASE_URL     = settings.supabase_url.rstrip("/")
SUPABASE_SERVICE = settings.supabase_service_role_key


# ── Schemas ───────────────────────────────────────────────────

class InviteIn(BaseModel):
    full_name: str = Field(min_length=2, max_length=150)
    email: EmailStr
    preferred_display_name: str | None = None
    phone: str | None = None
    role_name: str = "member"


class RoleAssignIn(BaseModel):
    role_name: str


class LoginCreateIn(BaseModel):
    role_name: str = "member"   # only used when the member has no login yet


# ── Routes ────────────────────────────────────────────────────

@router.get("/admin/roles")
async def list_roles(
    profile=Depends(require("members:read")),
    conn=Depends(get_conn),
):
    """List all system roles (used to populate role selectors in the frontend)."""
    rows = await conn.fetch(
        "select id, name, description, permissions from church.roles order by name"
    )
    return [dict(r) for r in rows]


@router.post("/admin/members/invite", status_code=201)
async def invite_member(
    body: InviteIn,
    profile=Depends(require("members:write")),
    conn=Depends(get_conn),
):
    # 1. Validate role
    role = await conn.fetchrow("select id from church.roles where name = $1", body.role_name)
    if not role:
        raise HTTPException(422, f"Unknown role: {body.role_name}")

    # 2. Create member record
    async with conn.transaction():
        member = await conn.fetchrow(
            """insert into church.members
                 (full_name, preferred_display_name, phone, email,
                  date_joined, membership_status)
               values ($1, $2, $3, $4, current_date, 'active')
               returning id, member_number""",
            body.full_name,
            body.preferred_display_name or body.full_name,
            body.phone,
            str(body.email),
        )
        await conn.execute(
            "insert into church.birthday_preferences (member_id) values ($1)",
            member["id"],
        )
        await audit(conn, profile["id"], "member.invite", "member", member["id"])

    # 3. Send Supabase invite email
    if not SUPABASE_URL or not SUPABASE_SERVICE:
        return {
            "member_id": str(member["id"]),
            "member_number": member["member_number"],
            "invite_sent": False,
            "note": "Supabase not configured — member created but no email sent.",
        }

    invite_payload = {
        "email": str(body.email),
        "data": {
            "full_name": body.full_name,
            "member_id": str(member["id"]),
            "role_name": body.role_name,
        },
    }

    async with httpx.AsyncClient() as client:
        resp = await client.post(
            f"{SUPABASE_URL}/auth/v1/admin/invite",
            json=invite_payload,
            headers={
                "apikey": SUPABASE_SERVICE,
                "Authorization": f"Bearer {SUPABASE_SERVICE}",
                "Content-Type": "application/json",
            },
            timeout=10,
        )

    if resp.status_code not in (200, 201):
        return {
            "member_id": str(member["id"]),
            "member_number": member["member_number"],
            "invite_sent": False,
            "email_error": resp.text,
        }

    auth_user = resp.json()

    # 4. Pre-create the profile if Supabase returned the auth user immediately
    auth_uid = auth_user.get("id")
    if auth_uid:
        await conn.execute(
            """insert into church.profiles (auth_user_id, display_name, email, role_id)
               values ($1::uuid, $2, $3, $4)
               on conflict (auth_user_id) do update
                 set display_name = excluded.display_name,
                     email        = excluded.email,
                     role_id      = excluded.role_id""",
            auth_uid,
            body.preferred_display_name or body.full_name,
            str(body.email),
            role["id"],
        )
        profile_row = await conn.fetchrow(
            "select id from church.profiles where auth_user_id = $1::uuid", auth_uid
        )
        if profile_row:
            await conn.execute(
                "update church.members set profile_id = $1 where id = $2",
                profile_row["id"], member["id"],
            )

    return {
        "member_id": str(member["id"]),
        "member_number": member["member_number"],
        "invite_sent": True,
    }


@router.patch("/admin/members/{member_id}/role")
async def assign_role(
    member_id: UUID,
    body: RoleAssignIn,
    profile=Depends(require("members:write")),
    conn=Depends(get_conn),
):
    """Assign a system role to the profile linked to this member."""
    role = await conn.fetchrow(
        "select id, name from church.roles where name = $1", body.role_name
    )
    if not role:
        raise HTTPException(422, f"Unknown role: {body.role_name}")

    member = await conn.fetchrow(
        "select profile_id from church.members where id = $1", member_id
    )
    if not member:
        raise HTTPException(404, "Member not found")

    if not member["profile_id"]:
        raise HTTPException(
            409,
            "This member has no login account yet. "
            "Invite them by email first, or wait until they sign up.",
        )

    await conn.execute(
        "update church.profiles set role_id = $1 where id = $2",
        role["id"], member["profile_id"],
    )
    await audit(
        conn, profile["id"], "member.role_assign", "member", member_id,
        {"role": body.role_name},
    )
    return {"ok": True, "role": body.role_name}


@router.post("/admin/members/{member_id}/login")
async def create_member_login(
    member_id: UUID,
    body: LoginCreateIn | None = None,
    profile=Depends(require("members:write")),
    conn=Depends(get_conn),
):
    """Give a member a login with a generated password, or reset it if they
    already have one. The password is returned ONCE so the admin can send it;
    the member must change it on first sign-in."""
    body = body or LoginCreateIn()
    member = await conn.fetchrow(
        """select m.id, m.full_name, m.preferred_display_name, m.email, m.phone,
                  m.member_number, m.profile_id, p.auth_user_id
             from church.members m
             left join church.profiles p on p.id = m.profile_id
            where m.id = $1""",
        member_id,
    )
    if not member:
        raise HTTPException(404, "Member not found")
    if not member["email"]:
        raise HTTPException(422, "Add an email address to this member first — it is their login.")

    email = member["email"].strip().lower()
    password = sb.generate_password()

    # A profile may already exist for this email (e.g. an earlier invite) but not be linked.
    auth_uid = member["auth_user_id"]
    if not auth_uid:
        existing = await conn.fetchrow(
            "select id, auth_user_id from church.profiles where lower(email) = $1", email
        )
        if existing:
            auth_uid = existing["auth_user_id"]
            await conn.execute(
                "update church.members set profile_id = $1 where id = $2", existing["id"], member_id
            )

    if auth_uid:
        await sb.set_auth_password(str(auth_uid), password)
        await conn.execute(
            "update church.profiles set must_change_password = true where auth_user_id = $1::uuid",
            str(auth_uid),
        )
        action = "member.login_reset"
    else:
        role = await conn.fetchrow("select id from church.roles where name = $1", body.role_name)
        if not role:
            raise HTTPException(422, f"Unknown role: {body.role_name}")
        new_uid = await sb.create_auth_user(email, password, member["full_name"])
        async with conn.transaction():
            prof = await conn.fetchrow(
                """insert into church.profiles
                     (auth_user_id, display_name, email, role_id, must_change_password)
                   values ($1::uuid, $2, $3, $4, true)
                   on conflict (auth_user_id) do update set must_change_password = true
                   returning id""",
                new_uid,
                member["preferred_display_name"] or member["full_name"],
                email,
                role["id"],
            )
            await conn.execute(
                "update church.members set profile_id = $1 where id = $2", prof["id"], member_id
            )
        action = "member.login_create"

    await audit(conn, profile["id"], action, "member", member_id)  # never log the password
    return {
        "full_name": member["full_name"],
        "member_number": member["member_number"],
        "email": email,
        "phone": member["phone"],
        "password": password,
    }