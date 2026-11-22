"""Admin routes for content management: activities, monthly word, sermons,
announcements, gallery, visitors, departments."""
from __future__ import annotations

from datetime import datetime, timezone
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from app.api.deps import DbConn, require_any
from app.schemas.activities import (
    ActivityCreate, CategoryOut, OccurrenceCreate, OccurrencePublic,
    OccurrenceUpdate, ReportCreate,
)
from app.schemas.content import (
    AlbumCreate, AlbumPublic, AnnouncementCreate, AnnouncementUpdate,
    MediaItem, MonthlyWordCreate, MonthlyWordPublic, MonthlyWordUpdate,
    SermonCreate, SermonPublic, SermonUpdate, VisitorAdmin,
)
from app.services import supabase_admin as sb
from app.services.audit import audit

# No prefix here — main.py mounts this at /api
router = APIRouter()

# ── helpers ───────────────────────────────────────────────────
# Wrapped in Depends() so FastAPI actually runs the permission check.
# (A bare checker function as a default value is treated as a query param,
#  which left every route below unauthenticated and crashed on actor["id"].)
CONTENT = Depends(require_any("content:manage"))
ACTIVITIES = Depends(require_any("activities:manage"))
MEMBERS_READ = Depends(require_any("members:read"))


class UploadSignIn(BaseModel):
    kind: str       # "gallery" | "sermon-video" | "sermon-thumb"
    filename: str


class MediaBatchIn(BaseModel):
    urls: list[str]
    caption: str | None = None


# ════════════════════════════════════════════════════════════════
#  UPLOADS  (browser uploads straight to Supabase Storage)
# ════════════════════════════════════════════════════════════════

@router.post("/admin/uploads/sign")
async def sign_upload(payload: UploadSignIn, actor=CONTENT):
    return await sb.sign_upload(payload.kind, payload.filename)


# ════════════════════════════════════════════════════════════════
#  ACTIVITIES
# ════════════════════════════════════════════════════════════════

@router.get("/admin/activities", response_model=list[OccurrencePublic])
async def admin_list_occurrences(
    conn: DbConn,
    actor=ACTIVITIES,
    status: str | None = None,
    year: int | None = None,
    month: int | None = None,
    limit: int = 50,
    offset: int = 0,
):
    filters = []
    params: list = []
    def p(v): params.append(v); return f"${len(params)}"
    if status:
        filters.append(f"ao.occurrence_status={p(status)}")
    if year:
        filters.append(f"extract(year from ao.start_at)={p(year)}")
    if month:
        filters.append(f"extract(month from ao.start_at)={p(month)}")
    where = ("where " + " and ".join(filters)) if filters else ""
    params += [limit, offset]
    rows = await conn.fetch(f"""
        select ao.id, ao.activity_id,
               coalesce(ao.title, a.title) as activity_title,
               ao.title, ac.name as category,
               ao.start_at, ao.end_at, ao.venue, ao.description,
               ao.cover_image_path, ao.occurrence_status,
               ao.registration_required, ao.registration_deadline,
               d.name as department
        from church.activity_occurrences ao
        join church.activities a on a.id = ao.activity_id
        left join church.activity_categories ac on ac.id = a.category_id
        left join church.departments d on d.id = a.organizing_department_id
        {where}
        order by ao.start_at desc
        limit ${len(params)-1} offset ${len(params)}""", *params)
    return [dict(r) for r in rows]


@router.post("/admin/activities/series", status_code=201)
async def create_activity_series(payload: ActivityCreate, conn: DbConn, actor=ACTIVITIES):
    row = await conn.fetchrow("""
        insert into church.activities (title,category_id,description,organizing_department_id,
                                recurrence_rule,default_venue,visibility,created_by)
        values ($1,$2,$3,$4,$5,$6,$7,$8) returning id""",
        payload.title, payload.category_id, payload.description,
        payload.organizing_department_id, payload.recurrence_rule,
        payload.default_venue, payload.visibility, actor["id"])
    await audit(conn, actor["id"], "create", "activity", row["id"])
    return {"id": row["id"]}


@router.post("/admin/activities/occurrences", status_code=201)
async def create_occurrence(payload: OccurrenceCreate, conn: DbConn, actor=ACTIVITIES):
    row = await conn.fetchrow("""
        insert into church.activity_occurrences
          (activity_id,title,start_at,end_at,venue,description,
           occurrence_status,registration_required,registration_deadline)
        values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id""",
        payload.activity_id, payload.title, payload.start_at, payload.end_at,
        payload.venue, payload.description, payload.occurrence_status,
        payload.registration_required, payload.registration_deadline)
    await audit(conn, actor["id"], "create", "activity_occurrence", row["id"])
    return {"id": row["id"]}


@router.patch("/admin/activities/occurrences/{occ_id}")
async def update_occurrence(occ_id: UUID, payload: OccurrenceUpdate, conn: DbConn, actor=ACTIVITIES):
    updates, params = [], []
    def p(v): params.append(v); return f"${len(params)}"
    for field, val in payload.model_dump(exclude_none=True).items():
        updates.append(f"{field}={p(val)}")
    if not updates:
        return {"detail": "nothing to update"}
    updates.append(f"updated_at={p(datetime.now(timezone.utc))}")
    params.append(occ_id)
    await conn.execute(
        f"update church.activity_occurrences set {','.join(updates)} where id=${len(params)}", *params)
    await audit(conn, actor["id"], "update", "activity_occurrence", occ_id,
                {"fields": list(payload.model_dump(exclude_none=True).keys())})
    return {"detail": "updated"}


@router.post("/admin/activities/occurrences/{occ_id}/publish")
async def publish_occurrence(occ_id: UUID, conn: DbConn, actor=ACTIVITIES):
    await conn.execute("""
        update church.activity_occurrences
        set occurrence_status='published', published_at=now(), updated_at=now()
        where id=$1""", occ_id)
    await audit(conn, actor["id"], "publish", "activity_occurrence", occ_id)
    return {"detail": "published"}


@router.post("/admin/activities/occurrences/{occ_id}/report", status_code=201)
async def submit_report(occ_id: UUID, payload: ReportCreate, conn: DbConn, actor=ACTIVITIES):
    await conn.execute("""
        insert into church.activity_reports
          (activity_occurrence_id,report_summary,attendance_total,outcomes,
           challenges,follow_up_actions,submitted_by,status)
        values ($1,$2,$3,$4,$5,$6,$7,'submitted')
        on conflict (activity_occurrence_id) do update set
          report_summary=excluded.report_summary,
          attendance_total=excluded.attendance_total,
          outcomes=excluded.outcomes,
          challenges=excluded.challenges,
          follow_up_actions=excluded.follow_up_actions,
          submitted_by=excluded.submitted_by,
          submitted_at=now(),
          status='submitted'""",
        occ_id, payload.report_summary, payload.attendance_total, payload.outcomes,
        payload.challenges, payload.follow_up_actions, actor["id"])
    await audit(conn, actor["id"], "submit_report", "activity_occurrence", occ_id)
    return {"detail": "report submitted"}


# ════════════════════════════════════════════════════════════════
#  MONTHLY WORD & PRAYER
# ════════════════════════════════════════════════════════════════

@router.get("/admin/monthly-word", response_model=list[MonthlyWordPublic])
async def admin_list_mwp(conn: DbConn, actor=CONTENT):
    rows = await conn.fetch("""
        select id,month,year,title,pastor_name,video_url,thumbnail_path,
               message_description,prayer_focus,scripture_reference,prayer_points,
               publication_status,published_at
        from church.monthly_word_prayer order by year desc,month desc""")
    return [dict(r) for r in rows]


@router.post("/admin/monthly-word", status_code=201)
async def create_mwp(payload: MonthlyWordCreate, conn: DbConn, actor=CONTENT):
    row = await conn.fetchrow("""
        insert into church.monthly_word_prayer
          (month,year,title,pastor_name,video_url,thumbnail_path,message_description,
           prayer_focus,scripture_reference,prayer_points,publication_status,created_by)
        values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) returning id""",
        payload.month, payload.year, payload.title, payload.pastor_name,
        payload.video_url, payload.thumbnail_path, payload.message_description,
        payload.prayer_focus, payload.scripture_reference,
        payload.prayer_points, payload.publication_status, actor["id"])
    await audit(conn, actor["id"], "create", "monthly_word_prayer", row["id"])
    return {"id": row["id"]}


@router.patch("/admin/monthly-word/{mwp_id}")
async def update_mwp(mwp_id: UUID, payload: MonthlyWordUpdate, conn: DbConn, actor=CONTENT):
    updates, params = [], []
    def p(v): params.append(v); return f"${len(params)}"
    data = payload.model_dump(exclude_none=True)
    for field, val in data.items():
        updates.append(f"{field}={p(val)}")
    if not updates:
        return {"detail": "nothing to update"}
    if data.get("publication_status") == "published":
        updates.append(f"published_at={p(datetime.now(timezone.utc))}")
    updates.append(f"updated_at={p(datetime.now(timezone.utc))}")
    params.append(mwp_id)
    await conn.execute(
        f"update church.monthly_word_prayer set {','.join(updates)} where id=${len(params)}", *params)
    await audit(conn, actor["id"], "update", "monthly_word_prayer", mwp_id)
    return {"detail": "updated"}


# ════════════════════════════════════════════════════════════════
#  SERMONS
# ════════════════════════════════════════════════════════════════

@router.get("/admin/sermons", response_model=list[SermonPublic])
async def admin_list_sermons(conn: DbConn, actor=CONTENT, limit: int = 50, offset: int = 0):
    rows = await conn.fetch("""
        select id,title,preacher_name,sermon_date,scripture_reference,
               category,description,video_url,audio_url,thumbnail_path,publication_status
        from church.sermons order by sermon_date desc nulls last, created_at desc
        limit $1 offset $2""", limit, offset)
    return [dict(r) for r in rows]


@router.post("/admin/sermons", status_code=201)
async def create_sermon(payload: SermonCreate, conn: DbConn, actor=CONTENT):
    row = await conn.fetchrow("""
        insert into church.sermons
          (title,preacher_name,sermon_date,scripture_reference,category,description,
           video_url,audio_url,thumbnail_path,publication_status,created_by)
        values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning id""",
        payload.title, payload.preacher_name, payload.sermon_date,
        payload.scripture_reference, payload.category, payload.description,
        payload.video_url, payload.audio_url, payload.thumbnail_path,
        payload.publication_status, actor["id"])
    await audit(conn, actor["id"], "create", "sermon", row["id"])
    return {"id": row["id"]}


@router.patch("/admin/sermons/{sermon_id}")
async def update_sermon(sermon_id: UUID, payload: SermonUpdate, conn: DbConn, actor=CONTENT):
    updates, params = [], []
    def p(v): params.append(v); return f"${len(params)}"
    for field, val in payload.model_dump(exclude_none=True).items():
        updates.append(f"{field}={p(val)}")
    if not updates:
        return {"detail": "nothing to update"}
    updates.append(f"updated_at={p(datetime.now(timezone.utc))}")
    params.append(sermon_id)
    await conn.execute(
        f"update church.sermons set {','.join(updates)} where id=${len(params)}", *params)
    await audit(conn, actor["id"], "update", "sermon", sermon_id)
    return {"detail": "updated"}


@router.delete("/admin/sermons/{sermon_id}")
async def archive_sermon(sermon_id: UUID, conn: DbConn, actor=CONTENT):
    await conn.execute(
        "update church.sermons set publication_status='archived',updated_at=now() where id=$1", sermon_id)
    await audit(conn, actor["id"], "archive", "sermon", sermon_id)
    return {"detail": "archived"}


# ════════════════════════════════════════════════════════════════
#  ANNOUNCEMENTS
# ════════════════════════════════════════════════════════════════

@router.get("/admin/announcements")
async def admin_list_announcements(conn: DbConn, actor=CONTENT):
    rows = await conn.fetch("""
        select id,title,body,target_audience,status,published_at,expires_at,created_at
        from church.announcements order by created_at desc""")
    return [dict(r) for r in rows]


@router.post("/admin/announcements", status_code=201)
async def create_announcement(payload: AnnouncementCreate, conn: DbConn, actor=CONTENT):
    published_at = datetime.now(timezone.utc) if payload.status == "published" else None
    row = await conn.fetchrow("""
        insert into church.announcements
          (title,body,target_audience,department_id,image_path,expires_at,status,published_at,created_by)
        values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id""",
        payload.title, payload.body, payload.target_audience,
        payload.department_id, payload.image_path, payload.expires_at,
        payload.status, published_at, actor["id"])
    await audit(conn, actor["id"], "create", "announcement", row["id"])
    return {"id": row["id"]}


@router.patch("/admin/announcements/{ann_id}")
async def update_announcement(ann_id: UUID, payload: AnnouncementUpdate, conn: DbConn, actor=CONTENT):
    updates, params = [], []
    def p(v): params.append(v); return f"${len(params)}"
    data = payload.model_dump(exclude_none=True)
    for field, val in data.items():
        updates.append(f"{field}={p(val)}")
    if data.get("status") == "published":
        updates.append(f"published_at={p(datetime.now(timezone.utc))}")
    updates.append(f"updated_at={p(datetime.now(timezone.utc))}")
    params.append(ann_id)
    await conn.execute(
        f"update church.announcements set {','.join(updates)} where id=${len(params)}", *params)
    await audit(conn, actor["id"], "update", "announcement", ann_id)
    return {"detail": "updated"}


# ════════════════════════════════════════════════════════════════
#  GALLERY
# ════════════════════════════════════════════════════════════════

@router.get("/admin/gallery")
async def admin_list_albums(conn: DbConn, actor=CONTENT):
    rows = await conn.fetch("""
        select ga.id,ga.title,ga.description,ga.album_date,ga.cover_image_path,
               ga.visibility, count(gm.id)::int as media_count
        from church.gallery_albums ga
        left join church.gallery_media gm
               on gm.album_id=ga.id and gm.publication_status='published'
        group by ga.id order by ga.album_date desc nulls last, ga.created_at desc""")
    return [dict(r) for r in rows]


@router.post("/admin/gallery/albums", status_code=201)
async def create_album(payload: AlbumCreate, conn: DbConn, actor=CONTENT):
    row = await conn.fetchrow("""
        insert into church.gallery_albums
          (title,description,activity_occurrence_id,album_date,visibility,created_by)
        values ($1,$2,$3,$4,$5,$6) returning id""",
        payload.title, payload.description, payload.activity_occurrence_id,
        payload.album_date, payload.visibility, actor["id"])
    await audit(conn, actor["id"], "create", "gallery_album", row["id"])
    return {"id": row["id"]}


@router.post("/admin/gallery/albums/{album_id}/media", status_code=201)
async def add_media(album_id: UUID, file_path: str, conn: DbConn, media_type: str = "image",
                    caption: str | None = None, actor=CONTENT):
    row = await conn.fetchrow("""
        insert into church.gallery_media (album_id,file_path,media_type,caption,created_by)
        values ($1,$2,$3,$4,$5) returning id""",
        album_id, file_path, media_type, caption, actor["id"])
    return {"id": row["id"]}


@router.post("/admin/gallery/albums/{album_id}/media/batch", status_code=201)
async def add_media_batch(album_id: UUID, payload: MediaBatchIn, conn: DbConn, actor=CONTENT):
    """Register several already-uploaded images at once. The first image
    becomes the album cover if it has none yet."""
    if not payload.urls:
        raise HTTPException(422, "No files given")
    async with conn.transaction():
        start = await conn.fetchval(
            "select coalesce(max(display_order), -1) + 1 from church.gallery_media where album_id=$1",
            album_id)
        for i, url in enumerate(payload.urls):
            await conn.execute("""
                insert into church.gallery_media
                  (album_id,file_path,media_type,caption,display_order,created_by)
                values ($1,$2,'image',$3,$4,$5)""",
                album_id, url, payload.caption, start + i, actor["id"])
        await conn.execute(
            "update church.gallery_albums set cover_image_path=$1, updated_at=now() "
            "where id=$2 and cover_image_path is null", payload.urls[0], album_id)
    await audit(conn, actor["id"], "upload", "gallery_album", album_id, {"count": len(payload.urls)})
    return {"added": len(payload.urls)}


@router.get("/admin/gallery/albums/{album_id}/media")
async def admin_album_media(album_id: UUID, conn: DbConn, actor=CONTENT):
    rows = await conn.fetch("""
        select id,file_path,media_type,caption,display_order,publication_status,created_at
        from church.gallery_media where album_id=$1 and publication_status='published'
        order by display_order, created_at""", album_id)
    return [dict(r) for r in rows]


@router.delete("/admin/gallery/media/{media_id}")
async def archive_media(media_id: UUID, conn: DbConn, actor=CONTENT):
    """Hide a photo from the gallery (the file stays in storage)."""
    await conn.execute(
        "update church.gallery_media set publication_status='archived' where id=$1", media_id)
    await audit(conn, actor["id"], "archive", "gallery_media", media_id)
    return {"detail": "archived"}


@router.post("/admin/gallery/media/{media_id}/tag-member", status_code=201)
async def tag_member(media_id: UUID, member_id: UUID, conn: DbConn, actor=CONTENT):
    await conn.execute("""
        insert into church.media_member_tags (media_id,member_id,tagged_by)
        values ($1,$2,$3) on conflict do nothing""",
        media_id, member_id, actor["id"])
    return {"detail": "tagged"}


# ════════════════════════════════════════════════════════════════
#  VISITORS
# ════════════════════════════════════════════════════════════════

@router.get("/admin/visitors")
async def admin_list_visitors(conn: DbConn, actor=MEMBERS_READ, status: str | None = None,
                               limit: int = 50, offset: int = 0):
    if status:
        rows = await conn.fetch("""
            select id,name,email,phone,visit_date,service_attended,
                   follow_up_permission,follow_up_status,created_at
            from church.visitors where follow_up_status=$1
            order by created_at desc limit $2 offset $3""", status, limit, offset)
    else:
        rows = await conn.fetch("""
            select id,name,email,phone,visit_date,service_attended,
                   follow_up_permission,follow_up_status,created_at
            from church.visitors order by created_at desc limit $1 offset $2""", limit, offset)
    return [dict(r) for r in rows]


@router.patch("/admin/visitors/{visitor_id}/status")
async def update_visitor_status(visitor_id: UUID, follow_up_status: str,
                                 assigned_to: UUID | None = None,
                                 conn: DbConn = None, actor=MEMBERS_READ):
    await conn.execute("""
        update church.visitors set follow_up_status=$1, assigned_to=$2, updated_at=now()
        where id=$3""", follow_up_status, assigned_to, visitor_id)
    await audit(conn, actor["id"], "update_visitor_status", "visitor",
                visitor_id, {"status": follow_up_status})
    return {"detail": "updated"}


# ════════════════════════════════════════════════════════════════
#  DEPARTMENTS
# ════════════════════════════════════════════════════════════════

@router.get("/admin/departments")
async def admin_list_departments(conn: DbConn, actor=MEMBERS_READ):
    rows = await conn.fetch("""
        select d.id,d.name,d.description,d.status,d.meeting_schedule,
               lm.preferred_display_name as leader_name,
               count(md.id)::int as member_count
        from church.departments d
        left join church.members lm on lm.id=d.leader_member_id
        left join church.member_departments md on md.department_id=d.id and md.status='active'
        group by d.id, lm.preferred_display_name
        order by d.name""")
    return [dict(r) for r in rows]


@router.post("/admin/departments", status_code=201)
async def create_department(name: str, description: str | None = None,
                             meeting_schedule: str | None = None,
                             conn: DbConn = None, actor=MEMBERS_READ):
    row = await conn.fetchrow("""
        insert into church.departments (name,description,meeting_schedule)
        values ($1,$2,$3) returning id""", name, description, meeting_schedule)
    await audit(conn, actor["id"], "create", "department", row["id"])
    return {"id": row["id"]}


@router.patch("/admin/departments/{dept_id}")
async def update_department(dept_id: UUID, name: str | None = None,
                             description: str | None = None,
                             leader_member_id: UUID | None = None,
                             meeting_schedule: str | None = None,
                             status: str | None = None,
                             conn: DbConn = None, actor=MEMBERS_READ):
    updates, params = [], []
    def p(v): params.append(v); return f"${len(params)}"
    mapping = {"name": name, "description": description,
                "leader_member_id": leader_member_id,
                "meeting_schedule": meeting_schedule, "status": status}
    for field, val in mapping.items():
        if val is not None:
            updates.append(f"{field}={p(val)}")
    if not updates:
        return {"detail": "nothing to update"}
    params.append(dept_id)
    await conn.execute(
        f"update church.departments set {','.join(updates)} where id=${len(params)}", *params)
    await audit(conn, actor["id"], "update", "department", dept_id)
    return {"detail": "updated"}


# ── Overview stats ────────────────────────────────────────────
@router.get("/admin/overview")
async def admin_overview(conn: DbConn, actor=MEMBERS_READ):
    total_members = await conn.fetchval(
        "select count(*) from church.members where membership_status='active'")
    pending_regs = await conn.fetchval(
        "select count(*) from church.member_registration_requests where status='pending'")
    pending_photos = await conn.fetchval(
        "select count(*) from church.member_photo_submissions where status='pending'")
    upcoming = await conn.fetchval("""
        select count(*) from church.activity_occurrences
        where occurrence_status='published' and start_at >= now()""")
    from app.services.settings import get_settings, church_today
    from app.services import birthdays as bday
    s = await get_settings(conn)
    today = church_today(s)
    today_bdays = await bday.celebrants(conn, today, today, today,
                                        s.get("leap_day_rule", "feb28"), public=False)
    return {
        "total_active_members": total_members,
        "pending_registrations": pending_regs,
        "pending_photos": pending_photos,
        "upcoming_activities": upcoming,
        "today_birthday_count": len(today_bdays),
    }