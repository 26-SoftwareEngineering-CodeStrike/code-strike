"""API evidence for POST /notifications/read-all and the preserved per-item read routes."""
from uuid import uuid4

import pytest
from sqlalchemy import event, select

from app.modules.notifications.models import Notification

READ_ALL = "/api/v1/notifications/read-all"


def seed(db_session_factory, recipient_id, *, unread=0, read=0):
    """Create `unread` unread and `read` already-read notifications for the recipient."""
    ids = []
    with db_session_factory.begin() as session:
        for index in range(unread + read):
            n = Notification(recipient_id=recipient_id, event="test.event", target_type="competition",
                             target_id=uuid4().hex, message=f"Notification {index}", is_read=index >= unread)
            session.add(n)
            session.flush()
            ids.append(n.id)
    return ids


def state(db_session_factory, recipient_id):
    """Return (total rows, unread rows) for the recipient, read in a fresh transaction."""
    with db_session_factory.begin() as session:
        rows = list(session.scalars(select(Notification).where(
            Notification.recipient_id == recipient_id)))
        return len(rows), sum(1 for n in rows if not n.is_read)


def test_read_all_requires_authentication(client, db_session_factory, make_user):
    actor_id, _ = make_user()
    seed(db_session_factory, actor_id, unread=1)
    response = client.post(READ_ALL)
    assert response.status_code == 401, response.text
    assert response.json()["code"] == "UNAUTHENTICATED"
    assert state(db_session_factory, actor_id) == (1, 1)


def test_read_all_rejects_invalid_token(client):
    response = client.post(READ_ALL, headers={"Authorization": "Bearer not-a-real-token"})
    assert response.status_code == 401, response.text
    assert response.json()["code"] == "UNAUTHENTICATED"


def test_read_all_empty_inbox(client, make_user):
    _, headers = make_user()
    response = client.post(READ_ALL, headers=headers)
    assert response.status_code == 200, response.text
    assert response.json() == {"updatedCount": 0, "unreadCount": 0}


def test_read_all_marks_only_previously_unread_rows(client, db_session_factory, make_user):
    actor_id, headers = make_user()
    seed(db_session_factory, actor_id, unread=3, read=2)
    response = client.post(READ_ALL, headers=headers)
    assert response.status_code == 200, response.text
    assert response.json() == {"updatedCount": 3, "unreadCount": 0}
    assert state(db_session_factory, actor_id) == (5, 0)


def test_read_all_is_idempotent(client, db_session_factory, make_user):
    actor_id, headers = make_user()
    seed(db_session_factory, actor_id, unread=4)
    first = client.post(READ_ALL, headers=headers)
    assert first.status_code == 200, first.text
    assert first.json() == {"updatedCount": 4, "unreadCount": 0}
    second = client.post(READ_ALL, headers=headers)
    assert second.status_code == 200, second.text
    assert second.json() == {"updatedCount": 0, "unreadCount": 0}
    third = client.post(READ_ALL, headers=headers)
    assert third.status_code == 200, third.text
    assert third.json() == {"updatedCount": 0, "unreadCount": 0}
    assert state(db_session_factory, actor_id) == (4, 0)


def test_read_all_only_touches_the_caller_rows(client, db_session_factory, make_user):
    actor_id, headers = make_user()
    other_id, other_headers = make_user()
    seed(db_session_factory, actor_id, unread=2)
    seed(db_session_factory, other_id, unread=3, read=1)

    response = client.post(READ_ALL, headers=headers)
    assert response.status_code == 200, response.text
    # Actor A's unreadCount must not include B's three unread rows.
    assert response.json() == {"updatedCount": 2, "unreadCount": 0}
    assert state(db_session_factory, actor_id) == (2, 0)
    # B is untouched: still 4 rows, 3 of them unread.
    assert state(db_session_factory, other_id) == (4, 3)

    # B's own call then sees exactly B's unread rows.
    other_response = client.post(READ_ALL, headers=other_headers)
    assert other_response.status_code == 200, other_response.text
    assert other_response.json() == {"updatedCount": 3, "unreadCount": 0}
    assert state(db_session_factory, other_id) == (4, 0)


def test_read_all_does_not_shadow_the_item_routes(client, db_session_factory, make_user):
    actor_id, headers = make_user()
    first, second, third = seed(db_session_factory, actor_id, unread=3)

    # The literal /read-all path must reach the bulk route, not a path-parameter route.
    bulk = client.post(READ_ALL, headers=headers)
    assert bulk.status_code == 200, bulk.text
    assert bulk.json() == {"updatedCount": 3, "unreadCount": 0}

    # The per-item routes keep their own semantics afterwards.
    patched = client.patch(f"/api/v1/notifications/{first}", headers=headers, json={"isRead": False})
    assert patched.status_code == 200, patched.text
    assert patched.json()["isRead"] is False
    assert patched.json()["id"] == first

    posted = client.post(f"/api/v1/notifications/{second}/update", headers=headers,
                         json={"isRead": False})
    assert posted.status_code == 200, posted.text
    assert posted.json()["isRead"] is False
    assert posted.json()["id"] == second

    fetched = client.get(f"/api/v1/notifications/{third}", headers=headers)
    assert fetched.status_code == 200, fetched.text
    assert fetched.json()["isRead"] is True

    assert state(db_session_factory, actor_id) == (3, 2)


def test_read_all_does_not_shadow_a_notification_named_like_the_bulk_path(
        client, db_session_factory, make_user):
    """An unknown id must still 404 on the item routes after /read-all was registered."""
    _, headers = make_user()
    assert client.get("/api/v1/notifications/read-all", headers=headers).status_code == 404
    assert client.patch("/api/v1/notifications/read-all", headers=headers,
                        json={"isRead": True}).status_code == 404
    assert client.post("/api/v1/notifications/read-all/update", headers=headers,
                       json={"isRead": True}).status_code == 404


def test_read_all_unread_count_sees_a_notification_created_before_the_count(
        client, db_session_factory, make_user):
    """Transaction-boundary evidence: a row committed between UPDATE and COUNT is counted."""
    actor_id, headers = make_user()
    seed(db_session_factory, actor_id, unread=2)

    probe = db_session_factory()
    engine = probe.get_bind()
    probe.close()

    seen = {"updated": False, "injected": False}

    def inject_between_update_and_count(conn, cursor, statement, parameters, context, executemany):
        head = statement.lstrip().upper()
        if not seen["updated"]:
            seen["updated"] = head.startswith("UPDATE")
            return
        if seen["injected"] or not head.startswith("SELECT"):
            return
        seen["injected"] = True
        # A separate connection commits a new unread row for the same actor.
        with db_session_factory.begin() as concurrent:
            concurrent.add(Notification(recipient_id=actor_id, event="concurrent.event",
                                        target_type="competition", target_id=uuid4().hex,
                                        message="Arrived mid-transaction", is_read=False))

    event.listen(engine, "before_cursor_execute", inject_between_update_and_count)
    try:
        response = client.post(READ_ALL, headers=headers)
    finally:
        event.remove(engine, "before_cursor_execute", inject_between_update_and_count)

    assert seen["injected"], "the injection hook never fired"
    assert response.status_code == 200, response.text
    # The two pre-existing unread rows were updated; the concurrent row is still unread.
    assert response.json() == {"updatedCount": 2, "unreadCount": 1}
    assert state(db_session_factory, actor_id) == (3, 1)


def test_inbox_unread_count_matches_read_all_scope(client, db_session_factory, make_user):
    """The bulk route and the inbox must agree on whose rows are counted."""
    actor_id, headers = make_user()
    other_id, _ = make_user()
    seed(db_session_factory, actor_id, unread=2)
    seed(db_session_factory, other_id, unread=5)

    inbox = client.get("/api/v1/notifications?offset=0&limit=1", headers=headers)
    assert inbox.status_code == 200, inbox.text
    assert inbox.json()["unreadCount"] == 2

    bulk = client.post(READ_ALL, headers=headers)
    assert bulk.status_code == 200, bulk.text
    assert bulk.json() == {"updatedCount": 2, "unreadCount": 0}

    after = client.get("/api/v1/notifications?offset=0&limit=1", headers=headers)
    assert after.status_code == 200, after.text
    assert after.json()["unreadCount"] == 0


@pytest.mark.parametrize("path", [READ_ALL])
def test_read_all_is_registered_in_openapi(client, path):
    schema = client.get("/api/v1/openapi.json")
    if schema.status_code != 200:
        pytest.skip("OpenAPI is disabled in this configuration")
    operation = schema.json()["paths"][path]["post"]
    assert operation["responses"]["200"]["content"]["application/json"]["schema"]["$ref"].endswith(
        "NotificationsReadAllOut")
