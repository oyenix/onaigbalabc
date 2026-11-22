from __future__ import annotations

from typing import Annotated

from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.core.db import get_conn
from app.core.security import decode_token

bearer = HTTPBearer(auto_error=False)


async def current_profile(
    creds: HTTPAuthorizationCredentials | None = Depends(bearer),
    conn=Depends(get_conn),
) -> dict:
    if creds is None:
        raise HTTPException(401, "Not authenticated")

    claims = decode_token(creds.credentials)
    auth_uid = claims.get("sub")
    if not auth_uid:
        raise HTTPException(401, "Token has no subject claim")

    row = await conn.fetchrow(
        """select p.id, p.display_name, p.email, p.status,
                  coalesce(r.name, 'member') as role,
                  coalesce(r.permissions, '{}') as permissions
             from church.profiles p
             left join church.roles r on r.id = p.role_id
            where p.auth_user_id = $1::uuid""",
        auth_uid,
    )

    if row is None:
        # First login after Supabase invite — auto-provision a basic profile.
        # The invite flow in members_ext.py pre-creates the profile, but a
        # direct sign-up (e.g. super_admin created via Supabase dashboard) may
        # not have one yet.
        member_role = await conn.fetchrow(
            "select id from church.roles where name = 'member'"
        )
        new_profile = await conn.fetchrow(
            """insert into church.profiles (auth_user_id, display_name, email, role_id)
               values ($1::uuid, $2, $3, $4)
               on conflict (auth_user_id) do update
                 set display_name = coalesce(church.profiles.display_name, excluded.display_name)
               returning id, display_name, email, status""",
            auth_uid,
            claims.get("email") or claims.get("user_metadata", {}).get("full_name"),
            claims.get("email"),
            member_role["id"] if member_role else None,
        )
        row = await conn.fetchrow(
            """select p.id, p.display_name, p.email, p.status,
                      coalesce(r.name, 'member') as role,
                      coalesce(r.permissions, '{}') as permissions
                 from church.profiles p
                 left join church.roles r on r.id = p.role_id
                where p.id = $1""",
            new_profile["id"],
        )

    if row["status"] != "active":
        raise HTTPException(403, "Account suspended")

    return dict(row)


def require(*perms: str):
    """User must hold every listed permission (or '*')."""
    async def checker(profile: dict = Depends(current_profile)) -> dict:
        held = set(profile["permissions"])
        if "*" not in held and not set(perms) <= held:
            raise HTTPException(403, "You do not have permission to do this")
        return profile
    return checker


def require_any(*perms: str):
    """User must hold at least one of the listed permissions (or '*')."""
    async def checker(profile: dict = Depends(current_profile)) -> dict:
        held = set(profile["permissions"])
        if "*" not in held and not held.intersection(perms):
            raise HTTPException(403, "You do not have permission to do this")
        return profile
    return checker


def has_perm(profile: dict, perm: str) -> bool:
    held = profile["permissions"]
    return "*" in held or perm in held


# Type alias used in route signatures: `conn: DbConn`
DbConn = Annotated[object, Depends(get_conn)]
