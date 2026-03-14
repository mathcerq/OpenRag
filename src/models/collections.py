"""Collection model — named groups for organizing documents."""

from dataclasses import dataclass, field
import time
import uuid


@dataclass
class Collection:
    collection_id: str = field(default_factory=lambda: str(uuid.uuid4()))
    name: str = ""
    owner: str = ""
    created_at: float = field(default_factory=time.time)
