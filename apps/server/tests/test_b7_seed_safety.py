"""B7 demo-seed safety regressions (#27).

The seed script is the only path that writes synthetic rows into a real database, so these
tests drive it end to end against isolated real MySQL databases. They cover the defects found
during the B7 integration review: demo-account ownership, cross-date idempotency, the dry-run
exit status, target-URL parsing and the reported created-row counts.
"""
from __future__ import annotations

import importlib.util
import os
import subprocess
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace
from uuid import uuid4

import pytest
import sqlalchemy as sa
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url

SERVER_ROOT = Path(__file__).resolve().parents[1]
SEED_PATH = SERVER_ROOT / "scripts" / "seed_beta_demo.py"
CONFIRM_TOKEN = "I-UNDERSTAND-THIS-WRITES-SYNTHETIC-DEMO-DATA"
STUDENT_PASSWORD = "demo-student-pass-1"
ADMIN_PASSWORD = "demo-admin-pass-1"


def _load_seed_module():
    spec = importlib.util.spec_from_file_location("seed_beta_demo", SEED_PATH)
    module = importlib.util.module_from_spec(spec)
    sys.modules["seed_beta_demo"] = module
    spec.loader.exec_module(module)
    return module


@pytest.fixture(scope="module")
def seed_module():
    return _load_seed_module()


@pytest.fixture
def seed_env(monkeypatch):
    """An isolated, migrated MySQL database wired to the seed script's own session factory."""
    mysql_url = os.getenv("TEST_MYSQL_URL")
    if not mysql_url:
        pytest.skip("TEST_MYSQL_URL is required; the seed script is only exercised on real MySQL")

    from alembic import command
    from alembic.config import Config

    from app.core.config import get_settings
    from app.db.session import get_engine, get_session_factory

    database = "codestrike_seed_" + uuid4().hex
    root_url = make_url(mysql_url)
    control = create_engine(root_url.set(database=None))
    with control.begin() as connection:
        connection.execute(
            text(f"CREATE DATABASE `{database}` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci")
        )
    url = root_url.set(database=database).render_as_string(hide_password=False)

    monkeypatch.setenv("DATABASE_URL", url)
    monkeypatch.setenv("APP_ENV", "test")
    monkeypatch.setenv("BETA_DEMO_SEED_TARGET_DATABASE", database)
    monkeypatch.setenv("BETA_DEMO_SEED_CONFIRM", CONFIRM_TOKEN)
    monkeypatch.setenv("BETA_DEMO_STUDENT_PASSWORD", STUDENT_PASSWORD)
    monkeypatch.setenv("BETA_DEMO_ADMIN_PASSWORD", ADMIN_PASSWORD)
    monkeypatch.delenv("BETA_DEMO_PLANNER_DATE", raising=False)

    get_settings.cache_clear()
    get_engine.cache_clear()
    get_session_factory.cache_clear()
    try:
        command.upgrade(Config(str(SERVER_ROOT / "alembic.ini")), "head")
        yield SimpleNamespace(database=database, url=url, seed=_load_seed_module())
    finally:
        get_settings.cache_clear()
        get_engine.cache_clear()
        get_session_factory.cache_clear()
        with control.begin() as connection:
            connection.execute(text(f"DROP DATABASE `{database}`"))
        control.dispose()


def _count(model):
    from app.db.session import get_session_factory

    with get_session_factory()() as session:
        return session.query(model).count()


def _snapshot():
    from app.modules.auth.models import User
    from app.modules.content.models import Post
    from app.modules.planner.models import PlannerItem
    from app.modules.profiles.models import Profile
    from app.modules.teams.models import Application, Membership

    return {
        "users": _count(User),
        "profiles": _count(Profile),
        "applications": _count(Application),
        "memberships": _count(Membership),
        "posts": _count(Post),
        "planner_items": _count(PlannerItem),
    }


def _planner_rows():
    from app.db.session import get_session_factory
    from app.modules.planner.models import PlannerItem

    with get_session_factory()() as session:
        rows = session.scalars(sa.select(PlannerItem).order_by(PlannerItem.id)).all()
        return [(row.id, row.date, row.title, row.course_key) for row in rows]


# --------------------------------------------------------------------- ownership


def test_repeated_seed_reuses_the_same_demo_account(seed_env):
    from app.core.security import verify_password
    from app.db.session import get_session_factory
    from app.modules.auth.models import User

    seed = seed_env.seed
    seed.run(dry_run=False)
    with get_session_factory()() as session:
        before = session.scalar(sa.select(User).where(User.username == "beta-demo-student"))
        first_id, first_hash = before.id, before.password_hash

    second = seed.run(dry_run=False)

    assert all(value == 0 for value in second.values())
    with get_session_factory()() as session:
        after = session.scalar(sa.select(User).where(User.username == "beta-demo-student"))
    assert after.id == first_id
    assert after.password_hash == first_hash
    assert verify_password(STUDENT_PASSWORD, after.password_hash)


def test_operator_changed_demo_password_is_preserved(seed_env):
    from app.core.security import hash_password, verify_password
    from app.db.session import get_session_factory
    from app.modules.auth.models import User

    seed = seed_env.seed
    seed.run(dry_run=False)
    with get_session_factory().begin() as session:
        user = session.scalar(sa.select(User).where(User.username == "beta-demo-student"))
        user.password_hash = hash_password("an-operator-chosen-password")

    seed.run(dry_run=False)

    with get_session_factory()() as session:
        user = session.scalar(sa.select(User).where(User.username == "beta-demo-student"))
    assert verify_password("an-operator-chosen-password", user.password_hash)
    assert not verify_password(STUDENT_PASSWORD, user.password_hash)


def test_foreign_account_holding_the_demo_username_is_rejected(seed_env):
    from app.core.security import hash_password, verify_password
    from app.db.session import get_session_factory
    from app.modules.auth.models import User

    seed = seed_env.seed
    with get_session_factory().begin() as session:
        session.add(
            User(
                id=str(uuid4()),
                username="beta-demo-student",
                role="Student",
                password_hash=hash_password("a-real-persons-password"),
            )
        )
    baseline = _snapshot()

    with pytest.raises(seed.GuardError, match="did not create"):
        seed.run(dry_run=False)

    assert _snapshot() == baseline, "the rejected run must roll back every demo row"
    with get_session_factory()() as session:
        victim = session.scalar(sa.select(User).where(User.username == "beta-demo-student"))
    assert verify_password("a-real-persons-password", victim.password_hash)


def test_demo_username_with_an_incompatible_role_is_rejected(seed_env):
    from app.core.security import hash_password
    from app.db.session import get_session_factory
    from app.modules.auth.models import User

    seed = seed_env.seed
    with get_session_factory().begin() as session:
        session.add(
            User(
                id=seed.demo_id("user", "beta-demo-admin"),
                username="beta-demo-admin",
                role="Student",
                password_hash=hash_password("not-an-admin"),
            )
        )
    baseline = _snapshot()

    with pytest.raises(seed.GuardError, match="role"):
        seed.run(dry_run=False)

    assert _snapshot() == baseline
    with get_session_factory()() as session:
        admin = session.scalar(sa.select(User).where(User.username == "beta-demo-admin"))
    assert admin.role == "Student", "the script must never promote an existing account"


# ------------------------------------------------------------------ idempotency


def test_reported_counts_are_real_row_differences(seed_env):
    seed = seed_env.seed
    counts = seed.run(dry_run=False)
    assert counts == {
        "users": 5,
        "skills": 8,
        "competitions": 6,
        "teams": 2,
        "applications": 3,
        "posts": 2,
        "planner_items": 3,
    }


def test_repeated_seed_is_idempotent_on_a_later_date(seed_env):
    seed = seed_env.seed
    seed.run(dry_run=False)
    rows_before = _planner_rows()
    assert len(rows_before) == 3

    real_utcnow = seed.utcnow
    seed.utcnow = lambda: (datetime.now(timezone.utc) + timedelta(days=3)).replace(tzinfo=None)
    try:
        second = seed.run(dry_run=False)
    finally:
        seed.utcnow = real_utcnow

    assert all(value == 0 for value in second.values())
    assert _planner_rows() == rows_before, "existing planner rows must not be updated or deleted"


def test_planner_date_override_keeps_repeated_runs_stable(seed_env, monkeypatch):
    seed = seed_env.seed
    monkeypatch.setenv("BETA_DEMO_PLANNER_DATE", "2026-12-20")
    seed.run(dry_run=False)
    rows_before = _planner_rows()

    real_utcnow = seed.utcnow
    seed.utcnow = lambda: (datetime.now(timezone.utc) + timedelta(days=9)).replace(tzinfo=None)
    try:
        second = seed.run(dry_run=False)
    finally:
        seed.utcnow = real_utcnow

    assert all(value == 0 for value in second.values())
    assert _planner_rows() == rows_before


def test_invalid_planner_date_override_is_rejected(seed_env, monkeypatch):
    seed = seed_env.seed
    monkeypatch.setenv("BETA_DEMO_PLANNER_DATE", "20-12-2026")
    with pytest.raises(seed.GuardError, match="YYYY-MM-DD"):
        seed.run(dry_run=False)


# ------------------------------------------------------------------ exit status


def _run_cli(seed_env, *args, **env_overrides):
    env = {**os.environ, **env_overrides}
    return subprocess.run(
        [sys.executable, str(SEED_PATH), *args],
        cwd=str(SERVER_ROOT),
        capture_output=True,
        text=True,
        env=env,
    )


def test_successful_dry_run_exits_zero_and_commits_nothing(seed_env):
    from app.modules.auth.models import User

    result = _run_cli(seed_env, "--dry-run")

    assert result.returncode == 0, result.stderr
    assert "No rows were committed" in result.stdout
    assert _count(User) == 0


def test_rejected_dry_run_exits_nonzero(seed_env):
    result = _run_cli(seed_env, "--dry-run", BETA_DEMO_SEED_TARGET_DATABASE="some_other_db")

    assert result.returncode != 0
    assert "some_other_db" in result.stderr


# ---------------------------------------------------------------- target parsing


def test_parse_target_defers_to_sqlalchemy(seed_module):
    host, database = seed_module.parse_target(
        "mysql+pymysql://user@127.0.0.1:3307@evil.example.com/safe_db"
    )
    assert host == "evil.example.com", "the manual split misread this host as loopback"
    assert database == "safe_db"


def test_parse_target_rejects_an_unparseable_url(seed_module):
    with pytest.raises(seed_module.GuardError):
        seed_module.parse_target("")
