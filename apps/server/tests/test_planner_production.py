"""Regression tests for the deployed Planner failure reported in issue #19.

The client used to assume twelve school periods and a teaching week of 1, so a
course saved from the deployed planner landed in the wrong week and a period the
server does not have was refused. The timetable is now served by the server, and
the partial updates have a POST route for the mini program, which cannot send
PATCH. The timetable values below are demonstration data only.
"""
import pytest

from app.core.config import get_settings

PRODUCTION_PERIOD_TIMES = (
    '{"1":["08:00","08:45"],"2":["08:55","09:40"],"3":["10:00","10:45"],'
    '"4":["10:55","11:40"],"5":["14:00","14:45"],"6":["14:55","15:40"],'
    '"7":["16:00","16:45"],"8":["16:55","17:40"]}'
)


@pytest.fixture
def timetable(monkeypatch):
    monkeypatch.setenv("SEMESTER_START_DATE", "2026-09-07")
    monkeypatch.setenv("PERIOD_TIMES", PRODUCTION_PERIOD_TIMES)
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()


def test_timetable_serves_the_configured_periods(client, student_headers, timetable):
    response = client.get("/api/v1/planner/timetable", headers=student_headers)
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["semesterStartDate"] == "2026-09-07"
    assert body["weekOneMonday"] == "2026-09-07"
    assert [row["period"] for row in body["periods"]] == list(range(1, 9))
    assert body["periods"][0]["startTime"] == "08:00:00"
    assert body["periods"][0]["endTime"] == "08:45:00"
    assert body["periods"][7]["endTime"] == "17:40:00"


def test_timetable_reports_the_teaching_week_of_a_date(client, student_headers, timetable):
    body = client.get("/api/v1/planner/timetable?date=2026-11-29", headers=student_headers).json()
    assert body["date"] == "2026-11-29"
    assert body["startWeek"] == 12
    assert body["weekday"] == 7

    first_week = client.get("/api/v1/planner/timetable?date=2026-09-07", headers=student_headers).json()
    assert first_week["startWeek"] == 1
    assert first_week["weekday"] == 1


def test_timetable_needs_a_signed_in_student(client, student_headers, admin_headers, timetable):
    assert client.get("/api/v1/planner/timetable").status_code == 401
    assert client.get("/api/v1/planner/timetable", headers=admin_headers).status_code == 403
    assert client.get("/api/v1/planner/timetable", headers=student_headers).status_code == 200


def test_timetable_reports_a_missing_configuration(client, student_headers, monkeypatch):
    monkeypatch.delenv("SEMESTER_START_DATE", raising=False)
    monkeypatch.setenv("PERIOD_TIMES", "{}")
    get_settings.cache_clear()
    try:
        response = client.get("/api/v1/planner/timetable", headers=student_headers)
        assert response.status_code == 503
        assert response.json()["code"] == "PLANNER_CONFIG_MISSING"
    finally:
        get_settings.cache_clear()


def test_course_saved_for_a_date_lands_on_that_date(client, student_headers, timetable):
    """The reported failure: a course saved from today's planner landed in week 1."""
    selected = client.get("/api/v1/planner/timetable?date=2026-11-29", headers=student_headers).json()
    body = {
        "kind": "Course", "title": "Design Research", "startWeek": selected["startWeek"],
        "weekday": selected["weekday"], "startPeriod": 1, "endPeriod": 2,
        "room": "B204", "occurrenceCount": 1,
    }
    created = client.post("/api/v1/planner/items", headers=student_headers, json=body)
    assert created.status_code == 201, created.text
    assert created.json()["items"][0]["date"] == "2026-11-29"
    assert created.json()["items"][0]["startTime"] == "08:00:00"
    assert created.json()["items"][0]["endTime"] == "09:40:00"

    day = client.get("/api/v1/planner/day?date=2026-11-29", headers=student_headers).json()
    assert day["total"] == 1
    week_one = client.get("/api/v1/planner/day?date=2026-09-08", headers=student_headers).json()
    assert week_one["total"] == 0


def test_periods_the_server_does_not_have_are_refused(client, student_headers, timetable):
    body = {
        "kind": "Course", "title": "Too Late", "startWeek": 12, "weekday": 7,
        "startPeriod": 9, "endPeriod": 12, "occurrenceCount": 1,
    }
    response = client.post("/api/v1/planner/items", headers=student_headers, json=body)
    assert response.status_code == 422
    assert response.json()["code"] == "PLANNER_PERIOD_UNKNOWN"


def test_post_route_updates_an_occurrence_like_patch(client, student_headers, timetable):
    created = client.post("/api/v1/planner/items", headers=student_headers, json={
        "kind": "Todo", "title": "Read", "date": "2026-11-29",
        "description": "Original", "occurrenceCount": 1}).json()
    item = created["items"][0]
    url = "/api/v1/planner/items/" + item["id"]

    patched = client.patch(url, headers=student_headers, json={"completed": True})
    posted = client.post(url + "/update", headers=student_headers, json={"title": "Changed"})
    assert patched.status_code == 200 and posted.status_code == 200
    assert posted.json()["title"] == "Changed"
    # A partial update must not clear the fields the client did not send.
    assert posted.json()["description"] == "Original"
    assert posted.json()["completed"] is True
    assert posted.json()["date"] == "2026-11-29"


def test_post_route_is_private_to_the_owner(client, student_headers, other_headers, admin_headers, timetable):
    item = client.post("/api/v1/planner/items", headers=student_headers, json={
        "kind": "Todo", "title": "Private", "date": "2026-11-29", "occurrenceCount": 1}).json()["items"][0]
    url = "/api/v1/planner/items/" + item["id"] + "/update"
    for headers, status in ((other_headers, 404), (admin_headers, 403)):
        assert client.post(url, headers=headers, json={"title": "Attack"}).status_code == status
    assert client.post(url).status_code == 401


def test_profile_post_route_keeps_the_partial_update(client, student_headers, other_headers, admin_headers):
    saved = client.post("/api/v1/profiles/me/update", headers=student_headers,
                         json={"name": "Ada", "college": "Engineering"})
    assert saved.status_code == 200, saved.text
    assert saved.json()["name"] == "Ada"
    assert saved.json()["college"] == "Engineering"

    # Only the name is sent, so the college keeps its stored value.
    again = client.post("/api/v1/profiles/me/update", headers=student_headers, json={"name": "Ada Lovelace"})
    assert again.status_code == 200
    assert again.json()["name"] == "Ada Lovelace"
    assert again.json()["college"] == "Engineering"

    # Another student owns their own profile and cannot touch the first one.
    assert client.post("/api/v1/profiles/me/update", headers=other_headers, json={"name": "X"}).status_code == 200
    assert client.get("/api/v1/profiles/me", headers=student_headers).json()["name"] == "Ada Lovelace"
    assert client.post("/api/v1/profiles/me/update", headers=admin_headers, json={"name": "X"}).status_code == 403
    assert client.post("/api/v1/profiles/me/update").status_code == 401


def test_post_routes_of_the_other_student_resources(client, admin_headers, make_user):
    _, author_headers = make_user(complete=True)
    _, stranger_headers = make_user(complete=True)
    competition = client.post("/api/v1/competitions", headers=admin_headers, json={
        "title": "Poster route check", "category": "Software",
        "description": "The POST compatibility routes of the student client.",
        "registrationDeadline": "2028-12-01T12:00:00Z",
        "eligibilityRules": "Enrolled students", "maxTeamSize": 4,
        "officialSourceUrl": "https://example.org/post-routes", "coverImage": None,
        "published": True}).json()

    post = client.post(f"/api/v1/competitions/{competition['id']}/posts", headers=author_headers,
                        json={"text": "First", "links": [], "images": []})
    assert post.status_code == 201, post.text
    post_id = post.json()["id"]
    approved = client.post(f"/api/v1/moderation/{post.json()['revisionId']}", headers=admin_headers,
                            json={"action": "Approve"})
    assert approved.status_code == 200, approved.text
    edited = client.post(f"/api/v1/posts/{post_id}/update", headers=author_headers,
                          json={"text": "Second", "links": [], "images": []})
    assert edited.status_code == 200, edited.text
    assert edited.json()["text"] == "Second"
    assert client.post(f"/api/v1/posts/{post_id}/update", headers=stranger_headers,
                        json={"text": "Attack"}).status_code == 403

    comment = client.post(f"/api/v1/posts/{post_id}/comments", headers=author_headers,
                           json={"text": "Nice", "parentId": None})
    assert comment.status_code == 201, comment.text
    comment_id = comment.json()["id"]
    edited_comment = client.post(f"/api/v1/comments/{comment_id}/update", headers=author_headers,
                                  json={"text": "Nicely done"})
    assert edited_comment.status_code == 200, edited_comment.text
    assert edited_comment.json()["text"] == "Nicely done"
    assert client.post(f"/api/v1/comments/{comment_id}/update", headers=stranger_headers,
                        json={"text": "Attack"}).status_code == 403
