from __future__ import annotations

from datetime import date as date_type
from uuid import UUID
from typing import Optional

from pydantic import BaseModel


class Celebrant(BaseModel):
    id: UUID
    display_name: str
    photo_path: str | None = None
    department: str | None = None
    date: Optional[date_type] = None
    is_today: bool = False
