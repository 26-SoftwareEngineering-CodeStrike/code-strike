"""Seed clearly-identifiable synthetic demonstration data for the Beta classroom demo.

Run from apps/server:

    python scripts/seed_beta_demo.py --dry-run
    BETA_DEMO_SEED_CONFIRM=I-UNDERSTAND-THIS-WRITES-SYNTHETIC-DEMO-DATA \
    BETA_DEMO_STUDENT_PASSWORD=... BETA_DEMO_ADMIN_PASSWORD=... \
    python scripts/seed_beta_demo.py

WHAT THIS IS NOT
----------------
The competitions, deadlines, teams and posts created here are **synthetic examples for
demonstration only**. They are not verified real university announcements and must never be
presented as such. Every record carries a visible ``[DEMO]`` marker.

SAFETY PROPERTIES
-----------------
* Idempotent. Every row has a deterministic UUIDv5 primary key and is inserted only when
  absent. Re-running creates nothing new and changes nothing existing, on any later date.
* Never truncates, drops, resets or migrates the database. Only INSERTs of new demo rows.
* Never overwrites an existing account's password. A username this script did not create is
  rejected outright rather than adopted, so demo rows are never attached to somebody else's
  account and an existing role is never changed.
* Never modifies pre-existing users, competitions, posts, teams or survey data.
* Credentials come from the environment, never from argv or the source file.
* Refuses to run unless an explicit confirmation token is supplied, and refuses to run
  against anything that does not look like a safe local target.

AUTHORISING A TARGET
--------------------
Every run must name the exact database it will touch, so "whatever DATABASE_URL happens to
be" is never enough::

    BETA_DEMO_SEED_TARGET_DATABASE=<the database in DATABASE_URL>

A non-loopback host additionally needs ``BETA_DEMO_ALLOW_REMOTE=1``.

A production-looking target (an ``APP_ENV`` outside the safe set, or a database name
containing prod/production/live/release) additionally needs::

    BETA_DEMO_SEED_PRODUCTION_OPT_IN=I-UNDERSTAND-THIS-WRITES-DEMO-DATA-TO-PRODUCTION
    BETA_DEMO_SEED_BACKUP_VERIFIED=1     # real writes only, not --dry-run

The production runbook requires ``deploy/backup-db.sh`` to have produced a non-empty archive
before ``BETA_DEMO_SEED_BACKUP_VERIFIED=1`` is set. ``--dry-run`` never commits, but it still
executes statements inside a transaction, so it also requires the target and production
opt-in acknowledgements.
"""
from __future__ import annotations

import argparse
import os
import sys
from datetime import date, datetime, time, timedelta, timezone
from pathlib import Path
from uuid import NAMESPACE_URL, uuid5

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import select  # noqa: E402
from sqlalchemy.engine import make_url  # noqa: E402
from sqlalchemy.exc import ArgumentError  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app.core.config import get_settings  # noqa: E402
from app.core.security import hash_password  # noqa: E402
from app.db.session import get_session_factory  # noqa: E402
from app.modules.auth.models import User  # noqa: E402
from app.modules.competitions.models import Community, Competition  # noqa: E402
from app.modules.content.models import Post, PostRevision  # noqa: E402
from app.modules.planner.models import PlannerItem  # noqa: E402
from app.modules.planner.service import _key as planner_course_key  # noqa: E402
from app.modules.profiles.models import Profile, ProfileSkill  # noqa: E402
from app.modules.skills.models import Skill  # noqa: E402
from app.modules.teams.models import (  # noqa: E402
    Application,
    Membership,
    RecruitmentRevision,
    Team,
    TeamSkill,
)

CONFIRM_TOKEN = 'I-UNDERSTAND-THIS-WRITES-SYNTHETIC-DEMO-DATA'
PRODUCTION_OPT_IN_TOKEN = 'I-UNDERSTAND-THIS-WRITES-DEMO-DATA-TO-PRODUCTION'
MARKER = '[DEMO] '
SAFE_ENVS = {'development', 'dev', 'test', 'testing', 'local', 'ci'}
LOOPBACK_HOSTS = {'127.0.0.1', 'localhost', '::1', 'db', 'mysql'}
UNSAFE_DB_TOKENS = ('prod', 'production', 'live', 'release')

DEMO_STUDENT = os.environ.get('BETA_DEMO_STUDENT_USERNAME', 'beta-demo-student')
DEMO_ADMIN = os.environ.get('BETA_DEMO_ADMIN_USERNAME', 'beta-demo-admin')


def demo_id(kind: str, natural_key: str) -> str:
    """Deterministic id so a second run resolves to the same row."""
    return str(uuid5(NAMESPACE_URL, f'codestrike-beta-demo/{kind}/{natural_key}'))


def utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


class GuardError(RuntimeError):
    pass


def parse_target(url: str) -> tuple[str, str]:
    """Return (host, database) from a SQLAlchemy MySQL URL.

    SQLAlchemy's own parser is authoritative here. Splitting the string by hand misreads a URL
    such as ``mysql+pymysql://user@127.0.0.1:3307@evil.example.com/db`` as loopback while the
    driver actually connects to ``evil.example.com``, which would skip the remote-host guard.
    """
    try:
        parsed = make_url(url)
    except (ArgumentError, ValueError) as error:
        raise GuardError(f'DATABASE_URL is not a parseable SQLAlchemy URL: {error}') from error
    return parsed.host or '', parsed.database or ''


def assert_safe_target(settings, *, dry_run: bool) -> None:
    """Refuse unless the operator has explicitly and narrowly authorised this exact target.

    Layered, and every layer must pass:

    1. ``BETA_DEMO_SEED_TARGET_DATABASE`` must name the database actually in DATABASE_URL,
       so the operator confirms the exact target rather than "whatever is configured".
    2. A non-loopback host additionally requires ``BETA_DEMO_ALLOW_REMOTE=1``.
    3. A production-looking target (unsafe ``APP_ENV`` or a production-like database name)
       additionally requires ``BETA_DEMO_SEED_PRODUCTION_OPT_IN`` and, for a real write,
       ``BETA_DEMO_SEED_BACKUP_VERIFIED=1``.
    """
    url = str(getattr(settings, 'database_url', '') or '')
    host, database = parse_target(url)
    env = (os.environ.get('APP_ENV') or getattr(settings, 'app_env', '') or '').strip().lower()

    declared = (os.environ.get('BETA_DEMO_SEED_TARGET_DATABASE') or '').strip()
    if not declared:
        raise GuardError(
            'Set BETA_DEMO_SEED_TARGET_DATABASE to the exact database you intend to seed '
            f'(this DATABASE_URL points at {database!r}).'
        )
    if declared != database:
        raise GuardError(
            f'BETA_DEMO_SEED_TARGET_DATABASE={declared!r} does not match the database in '
            f'DATABASE_URL ({database!r}). Refusing to seed a target the operator did not name.'
        )

    if host and host not in LOOPBACK_HOSTS and os.environ.get('BETA_DEMO_ALLOW_REMOTE') != '1':
        raise GuardError(
            f'Database host {host!r} is not loopback. Set BETA_DEMO_ALLOW_REMOTE=1 only if you '
            'are certain this is the intended remote target.'
        )

    production_like = (env not in SAFE_ENVS) or any(
        token in database.lower() for token in UNSAFE_DB_TOKENS
    )
    if production_like:
        if os.environ.get('BETA_DEMO_SEED_PRODUCTION_OPT_IN') != PRODUCTION_OPT_IN_TOKEN:
            raise GuardError(
                'This target looks like production. Set '
                f'BETA_DEMO_SEED_PRODUCTION_OPT_IN={PRODUCTION_OPT_IN_TOKEN} to proceed.'
            )
        if not dry_run and os.environ.get('BETA_DEMO_SEED_BACKUP_VERIFIED') != '1':
            raise GuardError(
                'A production write requires BETA_DEMO_SEED_BACKUP_VERIFIED=1. Run '
                'deploy/backup-db.sh and confirm the archive is non-empty first.'
            )


def read_password(name: str) -> str:
    value = os.environ.get(name, '')
    if not (10 <= len(value) <= 128):
        raise GuardError(f'{name} must be set to a 10-128 character password.')
    return value


def ensure_user(session: Session, username: str, role: str, password: str | None) -> User:
    """Return the demo user, creating it only when absent.

    A username this script did not create is never adopted: attaching a demo profile, planner
    rows, memberships or posts to somebody else's account would silently corrupt real data. An
    existing demo account's password is never touched.
    """
    expected_id = demo_id('user', username)
    existing = session.scalar(select(User).where(User.username == username))
    if existing is not None:
        if existing.id != expected_id:
            raise GuardError(
                f'Username {username!r} already belongs to an account this script did not create '
                f'(id {existing.id}). Refusing to attach demo data to it; choose a different '
                'BETA_DEMO_*_USERNAME.'
            )
        if existing.role != role:
            raise GuardError(
                f'Demo account {username!r} has role {existing.role!r} but {role!r} is required. '
                'Refusing to change an existing role.'
            )
        return existing
    if password is None:
        raise GuardError(f'User {username!r} does not exist and no password was supplied.')
    user = User(id=expected_id, username=username, role=role,
                password_hash=hash_password(password))
    session.add(user)
    session.flush()
    return user


def ensure_skill(session: Session, name: str) -> Skill:
    existing = session.scalar(select(Skill).where(Skill.name == name))
    if existing is not None:
        return existing
    skill = Skill(id=demo_id('skill', name), name=name)
    session.add(skill)
    session.flush()
    return skill


def ensure_competition(session: Session, slug: str, *, title: str, description: str,
                       category: str, days_from_now: int, eligibility: str,
                       max_team_size: int) -> Competition:
    cid = demo_id('competition', slug)
    existing = session.get(Competition, cid)
    if existing is not None:
        return existing
    competition = Competition(
        id=cid,
        title=f'{MARKER}{title}',
        description=f'{MARKER}Synthetic demonstration record. {description}',
        category=category,
        registration_deadline=utcnow() + timedelta(days=days_from_now),
        eligibility_rules=eligibility,
        max_team_size=max_team_size,
        official_source_url='https://example.invalid/demo-not-a-real-announcement',
        cover_image=None,
        published=True,
        deleted=False,
    )
    session.add(competition)
    session.flush()
    session.add(Community(id=demo_id('community', slug), competition_id=cid))
    session.flush()
    return competition


def ensure_team(session: Session, slug: str, *, competition: Competition, captain: User,
                name: str, summary: str, capacity: int, skills: list[Skill],
                approved: bool) -> Team:
    tid = demo_id('team', slug)
    team = session.get(Team, tid)
    if team is not None:
        return team
    team = Team(id=tid, competition_id=competition.id, captain_id=captain.id,
                name=f'{MARKER}{name}', summary=f'{MARKER}{summary}', capacity=capacity,
                lifecycle='Active', recruitment_switch='Open',
                publication='Published' if approved else 'Pending')
    session.add(team)
    session.flush()
    for skill in skills:
        session.add(TeamSkill(team_id=tid, skill_id=skill.id))
    session.add(Membership(id=demo_id('membership', slug), student_id=captain.id,
                           team_id=tid, competition_id=competition.id, status='Active'))
    payload = {'name': team.name, 'summary': team.summary, 'capacity': capacity,
               'skillIds': [s.id for s in skills]}
    revision = RecruitmentRevision(
        id=demo_id('recruitment', slug), team_id=tid, author_id=captain.id,
        payload=payload, status='Approved' if approved else 'Pending',
        decided_at=utcnow() if approved else None,
    )
    session.add(revision)
    session.flush()
    team.latest_revision_id = revision.id
    if approved:
        team.approved_revision_id = revision.id
    session.flush()
    return team


def ensure_application(session: Session, slug: str, *, applicant: User, team: Team,
                       status: str, reason: str | None = None) -> None:
    aid = demo_id('application', slug)
    if session.get(Application, aid) is not None:
        return
    decided = utcnow() if status in {'Approved', 'Rejected'} else None
    session.add(Application(id=aid, applicant_id=applicant.id, team_id=team.id,
                            competition_id=team.competition_id, status=status,
                            reason=reason, decided_at=decided))
    session.flush()
    if status == 'Approved':
        session.add(Membership(id=demo_id('membership', slug), student_id=applicant.id,
                               team_id=team.id, competition_id=team.competition_id,
                               status='Active'))
        session.flush()


def ensure_post(session: Session, slug: str, *, competition: Competition, author: User,
                text: str, approved: bool) -> None:
    pid = demo_id('post', slug)
    if session.get(Post, pid) is not None:
        return
    post = Post(id=pid, competition_id=competition.id, author_id=author.id)
    session.add(post)
    session.flush()
    revision = PostRevision(id=demo_id('post-revision', slug), post_id=pid,
                            text=f'{MARKER}{text}', links=[], image_ids=[],
                            status='Approved' if approved else 'Pending')
    session.add(revision)
    session.flush()
    post.latest_revision_id = revision.id
    if approved:
        post.public_revision_id = revision.id
    session.flush()


def ensure_planner_item(session: Session, owner: User, *, kind: str, title: str,
                        day: date, start: time | None = None, end: time | None = None,
                        description: str | None = None, deadline: datetime | None = None,
                        room: str | None = None) -> None:
    values = {'kind': kind, 'title': title, 'date': day,
              'start_time': start, 'end_time': end}
    key = planner_course_key(owner.id, values)
    natural = f'{owner.id}/{kind}/{title}/{day.isoformat()}/{start}/{end}'
    pid = demo_id('planner', natural)
    if session.get(PlannerItem, pid) is not None:
        return
    if key is not None and session.scalar(
            select(PlannerItem.id).where(PlannerItem.course_key == key)) is not None:
        return
    session.add(PlannerItem(id=pid, owner_id=owner.id, kind=kind,
                            title=f'{MARKER}{title}', date=day,
                            start_time=start, end_time=end, room=room,
                            description=description, deadline=deadline,
                            course_key=key))
    session.flush()


def ensure_profile(session: Session, user: User, *, name: str, college: str, major: str,
                   skills: list[Skill]) -> None:
    if session.get(Profile, user.id) is not None:
        return
    session.add(Profile(user_id=user.id, name=f'{MARKER}{name}', college=college,
                        major=major, academic_year='2026-2027', sex='Unspecified',
                        brief_cv=f'{MARKER}Synthetic demonstration profile.'))
    session.flush()
    for skill in skills:
        session.add(ProfileSkill(user_id=user.id, skill_id=skill.id))
    session.flush()


def resolve_planner_day(session: Session, owner: User) -> date:
    """Return one stable date for this owner's demo planner rows.

    The date is part of each planner row's deterministic identity, so a date that follows the
    clock would seed a fresh set of demo rows on every later day. An explicit
    ``BETA_DEMO_PLANNER_DATE`` wins; otherwise the date already used by this owner's demo rows
    is reused, which keeps repeated runs idempotent without updating or deleting anything.
    """
    override = (os.environ.get('BETA_DEMO_PLANNER_DATE') or '').strip()
    if override:
        try:
            return date.fromisoformat(override)
        except ValueError as error:
            raise GuardError(
                f'BETA_DEMO_PLANNER_DATE must be ISO YYYY-MM-DD, got {override!r}.'
            ) from error
    rows = session.scalars(select(PlannerItem).where(PlannerItem.owner_id == owner.id)).all()
    seeded = sorted(row.date for row in rows if row.title.startswith(MARKER))
    return seeded[0] if seeded else utcnow().date()


def run(dry_run: bool) -> dict[str, int]:
    settings = get_settings()
    assert_safe_target(settings, dry_run=dry_run)
    if not dry_run and os.environ.get('BETA_DEMO_SEED_CONFIRM') != CONFIRM_TOKEN:
        raise GuardError(
            'Refusing to write. Set BETA_DEMO_SEED_CONFIRM=' + CONFIRM_TOKEN + ' to proceed.'
        )
    student_password = read_password('BETA_DEMO_STUDENT_PASSWORD')
    admin_password = read_password('BETA_DEMO_ADMIN_PASSWORD')

    counts: dict[str, int] = {}

    session = get_session_factory()()
    try:
        before = {name: session.query(model).count() for name, model in (
            ('users', User), ('skills', Skill), ('competitions', Competition),
            ('teams', Team), ('applications', Application), ('posts', Post),
            ('planner_items', PlannerItem),
        )}

        student = ensure_user(session, DEMO_STUDENT, 'Student', student_password)
        ensure_user(session, DEMO_ADMIN, 'Admin', admin_password)
        extras = [
            ensure_user(session, f'{DEMO_STUDENT}-{n}', 'Student', student_password)
            for n in ('captain-a', 'captain-b', 'applicant')
        ]

        skill_names = ['Python', 'Java', 'Vue', 'Research', 'CAD', 'Product Design',
                       'Data Visualization', 'Mathematical Modeling']
        skills = {name: ensure_skill(session, name) for name in skill_names}
        ordered = list(skills.values())

        ensure_profile(session, student, name='Demo Student', college='Demo College',
                       major='Software Engineering', skills=ordered[:3])
        for extra, tag in zip(extras, ('Captain A', 'Captain B', 'Applicant')):
            ensure_profile(session, extra, name=tag, college='Demo College',
                           major='Computer Science', skills=ordered[:2])

        catalogue = [
            ('innovation', 'Campus Innovation Challenge', 'Interdisciplinary student innovation.',
             'Innovation', 12, 'Enrolled undergraduates', 5),
            ('robotics', 'Student Robotics League', 'Autonomous robot design and build.',
             'Engineering', 25, 'Enrolled undergraduates', 4),
            ('datathon', 'Campus Data Hackathon', 'Open data analysis and modelling.',
             'Mathematics', 5, 'Enrolled undergraduates', 3),
            ('design', 'Product Design Sprint', 'End-to-end product design in one weekend.',
             'Design', 40, 'Enrolled undergraduates', 4),
            ('research', 'Undergraduate Research Symposium', 'Poster and paper presentation.',
             'Research', 60, 'Enrolled undergraduates', 2),
            ('case', 'Business Case Competition', 'Strategy case analysis and pitch.',
             'Business', -5, 'Enrolled undergraduates', 4),
        ]
        competitions = {}
        for slug, title, desc, cat, days, elig, size in catalogue:
            competitions[slug] = ensure_competition(
                session, slug, title=title, description=desc, category=cat,
                days_from_now=days, eligibility=elig, max_team_size=size)

        team_a = ensure_team(session, 'team-a', competition=competitions['innovation'],
                             captain=extras[0], name='Demo Team Aurora',
                             summary='Synthetic demo team for the innovation challenge.',
                             capacity=4, skills=ordered[:2], approved=True)
        team_b = ensure_team(session, 'team-b', competition=competitions['robotics'],
                             captain=extras[1], name='Demo Team Borealis',
                             summary='Synthetic demo team for the robotics league.',
                             capacity=3, skills=ordered[2:4], approved=False)

        ensure_application(session, 'app-pending', applicant=extras[2], team=team_a,
                           status='Pending')
        ensure_application(session, 'app-approved', applicant=student, team=team_b,
                           status='Approved')
        ensure_application(session, 'app-rejected', applicant=extras[2], team=team_b,
                           status='Rejected', reason='[DEMO] Synthetic rejection reason.')

        ensure_post(session, 'post-approved', competition=competitions['innovation'],
                    author=student, text='Synthetic approved discussion post.', approved=True)
        ensure_post(session, 'post-pending', competition=competitions['robotics'],
                    author=extras[0], text='Synthetic post awaiting moderation.', approved=False)

        today = resolve_planner_day(session, student)
        ensure_planner_item(session, student, kind='Course', title='Demo Lecture',
                            day=today, start=time(8, 0), end=time(9, 40),
                            room='[DEMO] Room 101')
        ensure_planner_item(session, student, kind='TimedPlan', title='Demo Study Session',
                            day=today, start=time(14, 0), end=time(16, 0),
                            description='[DEMO] Synthetic timed plan.')
        ensure_planner_item(session, student, kind='Todo', title='Demo To-do',
                            day=today, deadline=utcnow() + timedelta(days=2),
                            description='[DEMO] Synthetic to-do.')

        after = {name: session.query(model).count() for name, model in (
            ('users', User), ('skills', Skill), ('competitions', Competition),
            ('teams', Team), ('applications', Application), ('posts', Post),
            ('planner_items', PlannerItem),
        )}
        for name in before:
            counts[name] = after[name] - before[name]

        if dry_run:
            session.rollback()
            return counts
        session.commit()
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()
    return counts


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--dry-run', action='store_true', help='Validate guards and exit.')
    args = parser.parse_args()
    try:
        counts = run(args.dry_run)
    except GuardError as error:
        parser.error(str(error))
    if args.dry_run:
        print('Dry run complete. No rows were committed.')
        print('Rows that would be created:')
    else:
        print('Demo seed complete. Rows created this run:')
    for name, value in sorted(counts.items()):
        print(f'  {name}: {value}')
    if not any(counts.values()):
        print('  (nothing new — the demo data was already present)')


if __name__ == '__main__':
    main()
