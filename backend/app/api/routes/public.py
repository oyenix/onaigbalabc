# NOTE: no `from __future__ import annotations` here. slowapi's @limiter.limit
# wraps the endpoints, and with string annotations FastAPI could not resolve
# VisitorIn / RegistrationIn, so it expected them as a ?body= query param and
# every visitor/registration form submit failed with 422.
from fastapi import APIRouter, Depends, HTTPException, Path, Query, Request
from pydantic import BaseModel
from slowapi import Limiter
from slowapi.util import get_remote_address

from app.core.db import get_conn
from app.schemas.birthdays import Celebrant
from app.schemas.members import RegistrationIn
from app.services import birthdays as bday
from app.services import supabase_admin as sb
from app.services.settings import PUBLIC_KEYS, church_today, get_settings

# No prefix here — main.py mounts this at /api/public
router = APIRouter()
limiter = Limiter(key_func=get_remote_address)

# ── Shared activity SELECT columns ────────────────────────────
_ACTIVITY_COLS = """
    ao.id,
    coalesce(ao.title, a.title) as title,
    ac.name as category,
    ao.start_at, ao.end_at, ao.venue, ao.description,
    ao.cover_image_path, ao.occurrence_status,
    ao.registration_required, ao.registration_deadline,
    d.name as department
"""

_ACTIVITY_JOINS = """
    from church.activity_occurrences ao
    join church.activities a on a.id = ao.activity_id
    left join church.activity_categories ac on ac.id = a.category_id
    left join church.departments d on d.id = a.organizing_department_id
"""

_PUBLIC_FILTER = "ao.occurrence_status = 'published' and a.visibility = 'public'"


# ════════════════════════════════════════════════════════════════
#  SETTINGS
# ════════════════════════════════════════════════════════════════

@router.get("/settings")
async def public_settings(conn=Depends(get_conn)):
    s = await get_settings(conn)
    return {k: s.get(k) for k in PUBLIC_KEYS}


# ════════════════════════════════════════════════════════════════
#  BIRTHDAYS
# ════════════════════════════════════════════════════════════════

@router.get("/birthdays/today", response_model=list[Celebrant])
async def birthdays_today(conn=Depends(get_conn)):
    s = await get_settings(conn)
    today = church_today(s)
    return await bday.celebrants(conn, today, today, today, s.get("leap_day_rule", "feb28"))


@router.get("/birthdays/week", response_model=list[Celebrant])
async def birthdays_week(conn=Depends(get_conn)):
    s = await get_settings(conn)
    today = church_today(s)
    start, end = bday.week_range(today)
    return await bday.celebrants(conn, start, end, today, s.get("leap_day_rule", "feb28"),
                                 require_date=True)


@router.get("/birthdays/month", response_model=list[Celebrant])
async def birthdays_month(year: int | None = Query(None, ge=1900, le=2200),
                          month: int | None = Query(None, ge=1, le=12),
                          conn=Depends(get_conn)):
    s = await get_settings(conn)
    today = church_today(s)
    year, month = year or today.year, month or today.month
    start, end = bday.month_range(year, month)
    return await bday.celebrants(conn, start, end, today, s.get("leap_day_rule", "feb28"),
                                 require_date=True)


# ════════════════════════════════════════════════════════════════
#  DEPARTMENTS
# ════════════════════════════════════════════════════════════════

@router.get("/departments")
async def public_departments(conn=Depends(get_conn)):
    rows = await conn.fetch(
        """select id, name, description, meeting_schedule
             from church.departments
            where status = 'active'
            order by name"""
    )
    return [dict(r) for r in rows]


# ════════════════════════════════════════════════════════════════
#  ACTIVITIES
# ════════════════════════════════════════════════════════════════

@router.get("/activities/upcoming")
async def upcoming_activities(limit: int = Query(6, ge=1, le=20), conn=Depends(get_conn)):
    rows = await conn.fetch(
        f"""select {_ACTIVITY_COLS} {_ACTIVITY_JOINS}
            where {_PUBLIC_FILTER}
              and ao.start_at >= now()
            order by ao.start_at
            limit $1""",
        limit,
    )
    return [dict(r) for r in rows]


@router.get("/activities")
async def list_activities(
    year: int | None = None,
    month: int | None = None,
    category: str | None = None,
    limit: int = Query(20, ge=1, le=100),
    offset: int = 0,
    conn=Depends(get_conn),
):
    filters = [_PUBLIC_FILTER]
    params: list = []

    def p(v):
        params.append(v)
        return f"${len(params)}"

    if year:
        filters.append(f"extract(year from ao.start_at) = {p(year)}")
    if month:
        filters.append(f"extract(month from ao.start_at) = {p(month)}")
    if category:
        filters.append(f"ac.name ilike {p(category)}")

    where = "where " + " and ".join(filters)
    params += [limit, offset]

    rows = await conn.fetch(
        f"""select {_ACTIVITY_COLS} {_ACTIVITY_JOINS}
            {where}
            order by ao.start_at desc
            limit ${len(params) - 1} offset ${len(params)}""",
        *params,
    )
    return [dict(r) for r in rows]


@router.get("/activities/{activity_id}")
async def activity_detail(activity_id: str, conn=Depends(get_conn)):
    row = await conn.fetchrow(
        f"""select {_ACTIVITY_COLS} {_ACTIVITY_JOINS}
            where ao.id = $1::uuid and {_PUBLIC_FILTER}""",
        activity_id,
    )
    if not row:
        raise HTTPException(404, "Activity not found")
    return dict(row)


# ════════════════════════════════════════════════════════════════
#  MONTHLY WORD & PRAYER
# ════════════════════════════════════════════════════════════════

_MWP_COLS = """
    id, month, year, title, pastor_name, video_url, thumbnail_path,
    message_description, prayer_focus, scripture_reference,
    prayer_points, published_at
"""


@router.get("/monthly-word/current")
async def current_monthly_word(conn=Depends(get_conn)):
    s = await get_settings(conn)
    today = church_today(s)
    row = await conn.fetchrow(
        f"""select {_MWP_COLS}
             from church.monthly_word_prayer
            where publication_status = 'published'
              and year = $1 and month = $2""",
        today.year, today.month,
    )
    if not row:
        row = await conn.fetchrow(
            f"""select {_MWP_COLS}
                 from church.monthly_word_prayer
                where publication_status = 'published'
                order by year desc, month desc
                limit 1"""
        )
    if not row:
        # Return 200 with null rather than 404 — the frontend treats absence as
        # "nothing to show" and the 404 would pollute server logs on every page load.
        return None
    return dict(row)


@router.get("/monthly-word")
async def monthly_word_archive(conn=Depends(get_conn)):
    rows = await conn.fetch(
        f"""select {_MWP_COLS}
             from church.monthly_word_prayer
            where publication_status = 'published'
            order by year desc, month desc"""
    )
    return [dict(r) for r in rows]


@router.get("/monthly-word/{year}/{month}")
async def monthly_word_by_date(
    year: int,
    month: int = Path(ge=1, le=12),
    conn=Depends(get_conn),
):
    row = await conn.fetchrow(
        f"""select {_MWP_COLS}
             from church.monthly_word_prayer
            where publication_status = 'published'
              and year = $1 and month = $2""",
        year, month,
    )
    if not row:
        raise HTTPException(404, "Monthly word not found")
    return dict(row)


# ════════════════════════════════════════════════════════════════
#  SERMONS
# ════════════════════════════════════════════════════════════════

@router.get("/sermons")
async def public_sermons(
    category: str | None = None,
    preacher: str | None = None,
    limit: int = Query(20, ge=1, le=100),
    offset: int = 0,
    conn=Depends(get_conn),
):
    filters = ["publication_status = 'published'"]
    params: list = []

    def p(v):
        params.append(v)
        return f"${len(params)}"

    if category:
        filters.append(f"category ilike {p(category)}")
    if preacher:
        filters.append(f"preacher_name ilike '%'||{p(preacher)}||'%'")

    where = "where " + " and ".join(filters)
    params += [limit, offset]

    rows = await conn.fetch(
        f"""select id, title, preacher_name, sermon_date, scripture_reference,
                   category, description, video_url, audio_url, thumbnail_path
              from church.sermons
             {where}
             order by sermon_date desc nulls last, created_at desc
             limit ${len(params) - 1} offset ${len(params)}""",
        *params,
    )
    return [dict(r) for r in rows]


@router.get("/sermons/{sermon_id}")
async def sermon_detail(sermon_id: str, conn=Depends(get_conn)):
    row = await conn.fetchrow(
        """select id, title, preacher_name, sermon_date, scripture_reference,
                  category, description, video_url, audio_url, thumbnail_path
             from church.sermons
            where id = $1::uuid and publication_status = 'published'""",
        sermon_id,
    )
    if not row:
        raise HTTPException(404, "Sermon not found")
    return dict(row)


# ════════════════════════════════════════════════════════════════
#  GALLERY
# ════════════════════════════════════════════════════════════════

@router.get("/gallery")
async def public_gallery(year: int | None = None, conn=Depends(get_conn)):
    params: list = []

    def p(v):
        params.append(v)
        return f"${len(params)}"

    year_filter = f"and extract(year from ga.album_date) = {p(year)}" if year else ""

    rows = await conn.fetch(
        f"""select ga.id, ga.title, ga.description, ga.album_date,
                   ga.cover_image_path, ga.visibility,
                   count(gm.id)::int as media_count
              from church.gallery_albums ga
              left join church.gallery_media gm
                     on gm.album_id = ga.id and gm.publication_status = 'published'
             where ga.visibility = 'public'
               {year_filter}
             group by ga.id
             order by ga.album_date desc nulls last, ga.created_at desc""",
        *params,
    )
    return [dict(r) for r in rows]


@router.get("/gallery/{album_id}/media")
async def album_media(album_id: str, conn=Depends(get_conn)):
    # Verify album exists and is public
    album = await conn.fetchrow(
        """select id from church.gallery_albums
            where id = $1::uuid and visibility = 'public'""",
        album_id,
    )
    if not album:
        raise HTTPException(404, "Album not found")

    rows = await conn.fetch(
        """select id, file_path, media_type, caption, display_order
             from church.gallery_media
            where album_id = $1::uuid and publication_status = 'published'
            order by display_order, created_at""",
        album_id,
    )
    return [dict(r) for r in rows]


@router.get("/gallery/photos")
async def all_gallery_photos(
    limit: int = Query(60, ge=1, le=200),
    offset: int = 0,
    conn=Depends(get_conn),
):
    """Every published photo from every public album, newest first."""
    rows = await conn.fetch(
        """select gm.id, gm.file_path, gm.media_type, gm.caption, gm.created_at,
                  ga.id as album_id, ga.title as album_title
             from church.gallery_media gm
             join church.gallery_albums ga on ga.id = gm.album_id
            where ga.visibility = 'public' and gm.publication_status = 'published'
              and gm.media_type = 'image'
            order by gm.created_at desc
            limit $1 offset $2""",
        limit, offset,
    )
    return [dict(r) for r in rows]


# ════════════════════════════════════════════════════════════════
#  ANNOUNCEMENTS
# ════════════════════════════════════════════════════════════════

@router.get("/announcements")
async def public_announcements(conn=Depends(get_conn)):
    rows = await conn.fetch(
        """select id, title, body, image_path, published_at
             from church.announcements
            where status = 'published'
              and target_audience = 'public'
              and (expires_at is null or expires_at > now())
            order by published_at desc
            limit 20"""
    )
    return [dict(r) for r in rows]


# ════════════════════════════════════════════════════════════════
#  VISITOR FORM
# ════════════════════════════════════════════════════════════════

class VisitorIn(BaseModel):
    name: str
    email: str | None = None
    phone: str | None = None
    service_attended: str | None = None
    message: str | None = None
    follow_up_permission: bool = False


@router.post("/visitors", status_code=201)
@limiter.limit("10/hour")
async def submit_visitor(request: Request, body: VisitorIn, conn=Depends(get_conn)):
    """Visitor card submission from the public 'Plan your visit' page."""
    await conn.execute(
        """insert into church.visitors
             (name, email, phone, service_attended, message, follow_up_permission)
           values ($1, $2, $3, $4, $5, $6)""",
        body.name, body.email, body.phone,
        body.service_attended, body.message, body.follow_up_permission,
    )
    return {"status": "received"}


# ════════════════════════════════════════════════════════════════
#  MEMBER REGISTRATION
# ════════════════════════════════════════════════════════════════

@router.post("/register", status_code=201)
@limiter.limit("5/hour")
async def register(request: Request, body: RegistrationIn, conn=Depends(get_conn)):
    """Online registration lands in a pending queue for admin review.

    If the applicant chose a password, their Supabase login is created now;
    approval links it to the new member record, rejection deletes it."""
    payload = body.model_dump(mode="json", exclude={"password"})

    if body.password:
        if not body.email:
            raise HTTPException(422, "An email address is required to create a login.")
        email = body.email.strip().lower()
        taken = await conn.fetchval(
            "select 1 from church.profiles where lower(email) = $1", email)
        if taken:
            raise HTTPException(409, "This email already has an account. Please sign in instead.")
        try:
            payload["auth_user_id"] = await sb.create_auth_user(email, body.password, body.full_name)
        except HTTPException as e:
            if "already" in str(e.detail).lower():
                raise HTTPException(409, "This email already has an account. Please sign in instead.")
            raise
        payload["email"] = email

    await conn.execute(
        "insert into church.member_registration_requests (payload) values ($1)", payload)
    return {"status": "pending"}