import json
import logging

import asyncpg

from app.core.config import settings

log = logging.getLogger(__name__)

pool: asyncpg.Pool | None = None

_DEAD_CONN_ERRORS = (
    asyncpg.ConnectionDoesNotExistError,
    asyncpg.TooManyConnectionsError,
    OSError,
)


async def _init(conn: asyncpg.Connection) -> None:
    await conn.set_type_codec(
        "jsonb", encoder=json.dumps, decoder=json.loads, schema="pg_catalog"
    )


async def connect() -> None:
    global pool
    pool = await asyncpg.create_pool(
        settings.database_url,
        min_size=1,
        max_size=10,
        init=_init,
        # Required for Supabase pgbouncer (transaction-mode pooler)
        statement_cache_size=0,
        # Recycle connections idle for more than 60 s so the pool never hands
        # out a TCP socket that pgbouncer already closed on its side.
        max_inactive_connection_lifetime=60,
    )


async def disconnect() -> None:
    if pool:
        await pool.close()


async def _acquire_live() -> asyncpg.Connection:
    """Acquire a connection that responds to a ping, retrying once on stale connections."""
    assert pool is not None
    for attempt in range(2):
        conn = await pool.acquire()
        try:
            await conn.execute("select 1")
            return conn
        except _DEAD_CONN_ERRORS as exc:
            await pool.release(conn, discard=True)
            if attempt == 0:
                log.warning("Stale DB connection discarded, retrying: %s", exc)
                try:
                    await pool.expire_connections()
                except Exception:
                    pass
                continue
            raise
    # unreachable, but keeps type checkers happy
    raise RuntimeError("Could not acquire a live database connection")


async def get_conn():
    """FastAPI dependency: yield a verified live connection."""
    conn = await _acquire_live()
    try:
        yield conn
    finally:
        await pool.release(conn)
