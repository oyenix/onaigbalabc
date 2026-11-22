"""
Seed standing weekly and monthly activities from the church bulletin.

Run from the backend/ folder (so .env is found):
    cd church-platform/backend
    python3 ../database/seed_activities.py

Or pass the DB URL directly:
    DATABASE_URL=postgresql://... python3 seed_activities.py

Generates:
  - 12 weeks of occurrences for every weekly activity
  - 4 months of occurrences for every monthly activity
  (all with occurrence_status = 'published')

Re-running is safe: activities are inserted with ON CONFLICT DO NOTHING
on the title, and occurrences skip any exact start_at duplicate.
"""

import asyncio
import os
import sys
from datetime import date, datetime, time, timedelta
from pathlib import Path

import asyncpg
from dotenv import load_dotenv

# ── Config ────────────────────────────────────────────────────

WEEKS_AHEAD  = 12   # generate this many weekly occurrences
MONTHS_AHEAD = 4    # generate this many monthly occurrences

# ── Load .env (look up two levels so this works from database/ or backend/) ──

for candidate in [Path(".env"), Path("../backend/.env"), Path("backend/.env")]:
    if candidate.exists():
        load_dotenv(candidate)
        break

DATABASE_URL = os.environ.get("DATABASE_URL", "")
if not DATABASE_URL:
    sys.exit("ERROR: DATABASE_URL not set. Run from the backend/ folder or set it manually.")


# ── Date helpers ──────────────────────────────────────────────

def next_weekday(from_date: date, dow: int) -> date:
    """Return the next occurrence of weekday `dow` (0=Mon … 6=Sun) on or after from_date.
    Python's weekday(): Mon=0, Tue=1, Wed=2, Thu=3, Fri=4, Sat=5, Sun=6.
    """
    days_ahead = (dow - from_date.weekday()) % 7
    return from_date + timedelta(days=days_ahead)


def nth_weekday_of_month(year: int, month: int, dow: int, n: int) -> date:
    """Return the n-th occurrence (1-indexed) of weekday dow in the given month."""
    first = date(year, month, 1)
    first_dow = next_weekday(first, dow)
    return first_dow + timedelta(weeks=n - 1)


def last_weekday_of_month(year: int, month: int, dow: int) -> date:
    """Return the last occurrence of weekday dow in the given month."""
    if month == 12:
        last_day = date(year + 1, 1, 1) - timedelta(days=1)
    else:
        last_day = date(year, month + 1, 1) - timedelta(days=1)
    return last_day - timedelta(days=(last_day.weekday() - dow) % 7)


def months_from(start: date, n: int):
    """Yield (year, month) for the next n months starting from start's month."""
    y, m = start.year, start.month
    for _ in range(n):
        yield y, m
        m += 1
        if m > 12:
            m = 1
            y += 1


def dt(d: date, t: time) -> datetime:
    return datetime(d.year, d.month, d.day, t.hour, t.minute)


# Python weekday: Mon=0 Tue=1 Wed=2 Thu=3 Fri=4 Sat=5 Sun=6
MON, TUE, WED, THU, FRI, SAT, SUN = 0, 1, 2, 3, 4, 5, 6

T900  = time(9,  0)
T1005 = time(10, 5)
T1200 = time(12, 0)
T1600 = time(16, 0)
T1700 = time(17, 0)
T1730 = time(17, 30)
T1800 = time(18, 0)


# ── Activity definitions ──────────────────────────────────────

# Each weekly entry: (title, category_name, dow, start_time, end_time_or_None)
WEEKLY = [
    # SUNDAY
    ("Sunday School / Ile Eko Ojo Isinmi",           "Sunday Worship Service", SUN, T900,  T1000 := time(10, 0)),
    ("Morning Service / Isin Owuro",                 "Sunday Worship Service", SUN, T1005, T1200),
    ("House Fellowship / Ipade ni Zone",             "Sunday Worship Service", SUN, T1700, T1800),
    # MONDAY
    ("Glorious Youth Fellowship / Ipade Egbe Odo To L'ogo", "Youth Fellowship", MON, T1700, T1800),
    # TUESDAY
    ("Drama Unit / Egbe Osere",                      "Departmental Meeting",   TUE, T1700, T1800),
    ("Women's Choir / Egbe Akorin Obinrin Onihinrere", "Choir Rehearsal",      TUE, T1730, T1830 := time(18, 30)),
    # WEDNESDAY
    ("Mid-week Bible Study / Isin Aarin Ose",        "Bible Study",            WED, T1700, T1800),
    # THURSDAY
    ("WMU / Egbe Obinrin Onihinrere",                "Departmental Meeting",   THU, T1700, T1800),
    ("Girls Auxiliary / Egbe Wundia",                "Departmental Meeting",   THU, T1700, T1800),
    ("Sunbeam / Egbe Irawo",                         "Children's Program",     THU, T1700, T1800),
    ("Lydia Circle / Egbe Lydia",                    "Departmental Meeting",   THU, T1700, T1800),
    # FRIDAY
    ("R.A / Egbe Iko Oba Orun",                      "Departmental Meeting",   FRI, T1700, T1800),
    ("Men's Fellowship / Egbe Okunrin Onihinrere",   "Departmental Meeting",   FRI, T1730, T1830),
    ("Choir / Egbe Akorin Odo (Fri)",                "Choir Rehearsal",        FRI, T1730, T1830),
    # SATURDAY
    ("Baptist Students' Fellowship / Egbe Akeeko",  "Youth Fellowship",       SAT, T1600, T1700),
    ("Sunday School Prep / Ipalemo Ile-Eko Isinmi",  "Sunday Worship Service", SAT, T1700, T1800),
    ("Children's Choir / Egbe Akorin Omode",         "Children's Program",     SAT, T1700, T1800),
    ("Choir / Egbe Akorin Odo (Sat)",                "Choir Rehearsal",        SAT, T1730, T1830),
]

# Each monthly entry:
#   (title, category_name, rule, start_time, end_time_or_None)
# rule is a tuple describing the date pattern:
#   ('nth', dow, n)          → n-th weekday of month (1-indexed)
#   ('last', dow)            → last weekday of month
MONTHLY = [
    # 3rd Saturday — EC / Church Board Meeting
    ("Church Board (EC) Meeting / Ipade Igbimo Ijo",      "Workers Meeting",    ('nth', SAT, 3), T1700, T1900 := time(19, 0)),
    # 2nd Friday — Prayer Vigil / Overcomers' Night
    ("Prayer Vigil / Ale Asegun (Overcomers' Night)",     "Prayer Meeting",     ('nth', FRI, 2), T2100 := time(21, 0), None),
    # Last Sunday evening — Celebration Service
    ("Celebration Service / Isin Asepo fun Ajoyo",        "Special Service",    ('last', SUN),   T1700, T1900),
    # 1st Sunday after morning service — Special Glorious Youth Meeting
    ("Special Glorious Youth Meeting / Ipade Odo To L'ogo (Monthly)", "Youth Fellowship", ('nth', SUN, 1), T1200, T1400 := time(14, 0)),
    # 1st Tuesday — Ruth Fellowship
    ("Ruth Fellowship / Ipade Egbe Ruth",                 "Departmental Meeting", ('nth', TUE, 1), T1700, T1800),
    # 2nd Saturday — Deacons' Fellowship
    ("Deacons' Fellowship / Ipejopo Awon Diakoni",        "Departmental Meeting", ('nth', SAT, 2), T1700, T1800),
]


# ── Seed logic ────────────────────────────────────────────────

async def seed():
    conn = await asyncpg.connect(
        DATABASE_URL, statement_cache_size=0
    )
    try:
        await run(conn)
    finally:
        await conn.close()


async def run(conn):
    today = date.today()
    added_activities = 0
    added_occurrences = 0

    # ── Category lookup ───────────────────────────────────────

    cat_rows = await conn.fetch("select id, name from church.activity_categories")
    cats = {r["name"]: r["id"] for r in cat_rows}

    def cat(name):
        c = cats.get(name)
        if c is None:
            raise ValueError(f"Category not found: {name!r}. Available: {list(cats)}")
        return c

    # ── Helper: upsert activity, return id ────────────────────

    async def upsert_activity(title, category_name, recurrence):
        # Check if an activity with this title already exists
        existing = await conn.fetchrow(
            "select id from church.activities where title = $1", title
        )
        if existing:
            # Update category and recurrence in case they changed
            await conn.execute(
                """update church.activities
                      set category_id = $2, recurrence_rule = $3
                    where id = $1""",
                existing["id"], cat(category_name), recurrence,
            )
            return existing["id"]
        # Insert new activity
        row = await conn.fetchrow(
            """insert into church.activities (title, category_id, recurrence_rule, visibility)
               values ($1, $2, $3, 'public')
               returning id""",
            title, cat(category_name), recurrence,
        )
        return row["id"]

    # ── Helper: insert occurrence (skip duplicates) ───────────

    async def insert_occ(activity_id, start_dt, end_dt):
        nonlocal added_occurrences
        # Skip if an occurrence for this activity at this exact start time exists
        existing = await conn.fetchval(
            """select id from church.activity_occurrences
                where activity_id = $1 and start_at = $2""",
            activity_id, start_dt,
        )
        if existing:
            return
        await conn.execute(
            """insert into church.activity_occurrences
                   (activity_id, start_at, end_at, occurrence_status)
               values ($1, $2, $3, 'published')""",
            activity_id, start_dt, end_dt,
        )
        added_occurrences += 1

    # ── Weekly activities ─────────────────────────────────────

    print("Seeding weekly activities…")
    for title, cat_name, dow, t_start, t_end in WEEKLY:
        act_id = await upsert_activity(title, cat_name, "WEEKLY")
        added_activities += 1
        first = next_weekday(today, dow)
        for w in range(WEEKS_AHEAD):
            d = first + timedelta(weeks=w)
            end_dt = dt(d, t_end) if t_end else None
            await insert_occ(act_id, dt(d, t_start), end_dt)

    # ── Monthly activities ────────────────────────────────────

    print("Seeding monthly activities…")
    for title, cat_name, rule, t_start, t_end in MONTHLY:
        act_id = await upsert_activity(title, cat_name, "MONTHLY")
        added_activities += 1
        for y, m in months_from(today, MONTHS_AHEAD):
            if rule[0] == 'nth':
                _, dow, n = rule
                d = nth_weekday_of_month(y, m, dow, n)
            else:  # 'last'
                _, dow = rule
                d = last_weekday_of_month(y, m, dow)
            # Skip dates in the past
            if d < today:
                continue
            end_dt = dt(d, t_end) if t_end else None
            await insert_occ(act_id, dt(d, t_start), end_dt)

    print(f"\n✓ {added_activities} activities upserted")
    print(f"✓ {added_occurrences} new occurrences inserted")
    print("  (existing occurrences were skipped — safe to re-run)")


if __name__ == "__main__":
    asyncio.run(seed())