"""Beta Sprint B1 tests for Issue #19: 1-12 period defaults, UTC+8 weeks & k/N series."""
import pytest

from app.core.config import DEFAULT_PERIOD_TIMES, get_settings


@pytest.fixture
def default_twelve_periods(monkeypatch):
    monkeypatch.setenv("SEMESTER_START_DATE", "2026-09-07")
    monkeypatch.delenv("PERIOD_TIMES", raising=False)
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()


def test_default_period_times_fallback_provides_periods_1_to_12(
    client, student_headers, default_twelve_periods
):
    response = client.get("/api/v1/planner/timetable?date=2026-12-04", headers=student_headers)
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["semesterStartDate"] == "2026-09-07"
    assert body["weekOneMonday"] == "2026-09-07"
    assert body["date"] == "2026-12-04"
    assert body["startWeek"] == 13
    assert body["weekday"] == 5
    assert isinstance(body["currentTeachingWeek"], int)
    assert body["currentTeachingWeek"] >= 1
    assert [row["period"] for row in body["periods"]] == list(range(1, 13))
    assert body["periods"][8]["startTime"] == f"{DEFAULT_PERIOD_TIMES['9'][0]}:00"
    assert body["periods"][11]["endTime"] == f"{DEFAULT_PERIOD_TIMES['12'][1]}:00"


def test_blank_period_times_env_falls_back_to_12_periods(client, student_headers, monkeypatch):
    monkeypatch.setenv("SEMESTER_START_DATE", "2026-09-07")
    monkeypatch.setenv("PERIOD_TIMES", "   ")
    get_settings.cache_clear()
    try:
        response = client.get("/api/v1/planner/timetable", headers=student_headers)
        assert response.status_code == 200, response.text
        assert [row["period"] for row in response.json()["periods"]] == list(range(1, 13))
    finally:
        get_settings.cache_clear()


def test_malformed_period_times_json_returns_503_instead_of_crash(
    client, student_headers, monkeypatch
):
    monkeypatch.setenv("SEMESTER_START_DATE", "2026-09-07")
    monkeypatch.setenv("PERIOD_TIMES", "{not-valid-json")
    get_settings.cache_clear()
    try:
        response = client.get("/api/v1/planner/timetable", headers=student_headers)
        assert response.status_code == 503
        assert response.json()["code"] == "PLANNER_CONFIG_MISSING"
    finally:
        get_settings.cache_clear()


def test_evening_course_periods_9_to_12_and_recurrence_kn_metadata(
    client, student_headers, default_twelve_periods
):
    payload = {
        "kind": "Course",
        "title": "Software Engineering Studio",
        "startWeek": 13,
        "weekday": 5,
        "startPeriod": 9,
        "endPeriod": 12,
        "room": "Lab 402",
        "occurrenceCount": 4,
    }
    created = client.post("/api/v1/planner/items", headers=student_headers, json=payload)
    assert created.status_code == 201, created.text
    items = created.json()["items"]
    assert len(items) == 4
    assert items[0]["date"] == "2026-12-04"
    assert items[0]["startTime"] == "19:00:00"
    assert items[0]["endTime"] == "22:25:00"
    assert [(i["occurrenceNumber"], i["occurrenceCount"]) for i in items] == [
        (1, 4), (2, 4), (3, 4), (4, 4)
    ]

    # Day and week views report the same k/N metadata.
    week = client.get("/api/v1/planner/week?date=2026-12-04", headers=student_headers).json()
    assert week["total"] == 1
    assert week["items"][0]["occurrenceNumber"] == 1
    assert week["items"][0]["occurrenceCount"] == 4

    # Single-occurrence detail reports exact series index.
    third = client.get(f"/api/v1/planner/items/{items[2]['id']}", headers=student_headers).json()
    assert (third["occurrenceNumber"], third["occurrenceCount"]) == (3, 4)

    # Deleting the 2nd occurrence recalculates surviving k/N cleanly across remaining siblings.
    deleted = client.delete(f"/api/v1/planner/items/{items[1]['id']}", headers=student_headers)
    assert deleted.status_code == 204
    third_after = client.get(
        f"/api/v1/planner/items/{items[2]['id']}", headers=student_headers
    ).json()
    assert (third_after["occurrenceNumber"], third_after["occurrenceCount"]) == (2, 3)

    # Updating an occurrence via POST /update preserves accurate k/N.
    updated = client.post(
        f"/api/v1/planner/items/{items[0]['id']}/update",
        headers=student_headers,
        json={"room": "Lab 405", "startPeriod": 9, "endPeriod": 10},
    )
    assert updated.status_code == 200, updated.text
    updated_body = updated.json()
    assert updated_body["endTime"] == "20:40:00"
    assert (updated_body["occurrenceNumber"], updated_body["occurrenceCount"]) == (1, 3)
