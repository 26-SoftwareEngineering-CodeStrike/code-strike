from pydantic import BaseModel, ConfigDict, Field


class NotificationsReadAllOut(BaseModel):
    """Result of the bulk mark-as-read route.

    ``updatedCount`` counts rows actually changed; ``unreadCount`` is re-read inside the
    same transaction and may be non-zero when a notification arrives concurrently.
    """

    model_config = ConfigDict(extra="forbid")
    updatedCount: int = Field(ge=0)
    unreadCount: int = Field(ge=0)
