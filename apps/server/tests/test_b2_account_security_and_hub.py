"""B2 MySQL-backed regression tests for account security and personal asset hub."""
from app.core.config import get_settings
from app.modules.auth.mailer import get_mailer
from test_auth_profiles import auth_api, signup
from test_content_moderation import competition, complete_profile

# auth_api is re-exported so pytest can resolve it as a fixture parameter here.
__all__ = ["auth_api"]


class RecordingMailer:
    def __init__(self):
        self.sent: list[tuple[str, str, str]] = []

    def send_code(self, email: str, code: str, purpose: str) -> None:
        self.sent.append((email, code, purpose))


def test_b2_change_password_revokes_all_sessions_and_requires_relogin(auth_api):
    client, _factory, _app = auth_api
    headers1 = signup(client, 'b2_sec_user')
    login2 = client.post(
        '/api/v1/auth/login',
        json={'username': 'b2_sec_user', 'password': 'Password-12345'},
    )
    assert login2.status_code == 200
    headers2 = {'Authorization': f"Bearer {login2.json()['accessToken']}"}

    bad = client.post(
        '/api/v1/auth/password/change',
        headers=headers1,
        json={'currentPassword': 'WrongPass-2026!', 'newPassword': 'UpdatedPass-2026!'},
    )
    assert bad.status_code == 401
    assert bad.json()['code'] == 'INVALID_CREDENTIALS'

    changed = client.post(
        '/api/v1/auth/password/change',
        headers=headers1,
        json={'currentPassword': 'Password-12345', 'newPassword': 'UpdatedPass-2026!'},
    )
    assert changed.status_code == 200
    assert 'message' in changed.json()

    # Both active tokens must be revoked immediately.
    assert client.get('/api/v1/auth/me', headers=headers1).status_code == 401
    assert client.get('/api/v1/auth/me', headers=headers2).status_code == 401

    old_login = client.post(
        '/api/v1/auth/login',
        json={'username': 'b2_sec_user', 'password': 'Password-12345'},
    )
    assert old_login.status_code == 401
    new_login = client.post(
        '/api/v1/auth/login',
        json={'username': 'b2_sec_user', 'password': 'UpdatedPass-2026!'},
    )
    assert new_login.status_code == 200


def test_b2_email_binding_smtp_unavailable_and_recovery_flow(auth_api, monkeypatch):
    client, _factory, app = auth_api
    headers = signup(client, 'b2_mail_user')
    assert client.get('/api/v1/auth/me', headers=headers).json()['email'] is None

    monkeypatch.delenv('SMTP_HOST', raising=False)
    monkeypatch.delenv('SMTP_FROM', raising=False)
    get_settings.cache_clear()
    try:
        unavail_bind = client.post(
            '/api/v1/auth/email/code',
            headers=headers,
            json={'email': 'student@campus.edu'},
        )
        assert unavail_bind.status_code == 503
        assert unavail_bind.json()['code'] == 'EMAIL_UNAVAILABLE'

        unavail_rec = client.post(
            '/api/v1/auth/password/recovery/code',
            json={'email': 'student@campus.edu'},
        )
        assert unavail_rec.status_code == 503
        assert unavail_rec.json()['code'] == 'EMAIL_UNAVAILABLE'
    finally:
        get_settings.cache_clear()

    mailer = RecordingMailer()
    app.dependency_overrides[get_mailer] = lambda: mailer
    try:
        sent = client.post(
            '/api/v1/auth/email/code',
            headers=headers,
            json={'email': 'student@campus.edu'},
        )
        assert sent.status_code == 200
        bind_code = mailer.sent[-1][1]

        # Immediate second request hits cooldown (429 CODE_COOLDOWN).
        cooldown = client.post(
            '/api/v1/auth/email/code',
            headers=headers,
            json={'email': 'student@campus.edu'},
        )
        assert cooldown.status_code == 429
        assert cooldown.json()['code'] == 'CODE_COOLDOWN'

        verified = client.post(
            '/api/v1/auth/email/verify',
            headers=headers,
            json={'email': 'student@campus.edu', 'code': bind_code},
        )
        assert verified.status_code == 200
        assert client.get('/api/v1/auth/me', headers=headers).json()['email'] == 'student@campus.edu'

        # Recover password using bound email only.
        rec_sent = client.post(
            '/api/v1/auth/password/recovery/code',
            json={'email': 'student@campus.edu'},
        )
        assert rec_sent.status_code == 200
        rec_code = mailer.sent[-1][1]
        reset = client.post(
            '/api/v1/auth/password/recovery',
            json={
                'email': 'student@campus.edu',
                'code': rec_code,
                'newPassword': 'RecoveredPass-2026!',
            },
        )
        assert reset.status_code == 200
        assert client.get('/api/v1/auth/me', headers=headers).status_code == 401
        relogin = client.post(
            '/api/v1/auth/login',
            json={'username': 'b2_mail_user', 'password': 'RecoveredPass-2026!'},
        )
        assert relogin.status_code == 200
    finally:
        app.dependency_overrides.pop(get_mailer, None)


def test_b2_personal_hub_my_posts_statuses_and_favorites(
    client,
    student_headers,
    other_headers,
    admin_headers,
):
    comp = competition(client, admin_headers, title='B2 Personal Hub Cup')
    complete_profile(client, student_headers, admin_headers)

    # Post 1: Approved
    p1 = client.post(
        f"/api/v1/competitions/{comp['id']}/posts",
        headers=student_headers,
        json={'text': 'Approved campus guide', 'links': [], 'images': []},
    )
    assert p1.status_code == 201
    assert client.post(
        f"/api/v1/moderation/{p1.json()['revisionId']}",
        headers=admin_headers,
        json={'action': 'Approve'},
    ).status_code == 200

    # Post 2: Rejected
    p2 = client.post(
        f"/api/v1/competitions/{comp['id']}/posts",
        headers=student_headers,
        json={'text': 'Rejected draft', 'links': [], 'images': []},
    )
    assert p2.status_code == 201
    assert client.post(
        f"/api/v1/moderation/{p2.json()['revisionId']}",
        headers=admin_headers,
        json={'action': 'Reject', 'reason': 'Needs clearer scope'},
    ).status_code == 200

    # Post 3: Pending (edited before review -> previous Pending revision becomes Superseded)
    p3 = client.post(
        f"/api/v1/competitions/{comp['id']}/posts",
        headers=student_headers,
        json={'text': 'Pending v1', 'links': [], 'images': []},
    )
    assert p3.status_code == 201
    p3_edit = client.post(
        f"/api/v1/posts/{p3.json()['id']}/update",
        headers=student_headers,
        json={'text': 'Pending v2', 'links': [], 'images': []},
    )
    assert p3_edit.status_code == 200

    # Reader favorites Post 1
    fav = client.put(
        f"/api/v1/posts/{p1.json()['id']}/interactions/Favorite",
        headers=other_headers,
    )
    assert fav.status_code == 200

    my_posts = client.get('/api/v1/me/posts', headers=student_headers)
    assert my_posts.status_code == 200
    status_by_id = {row['id']: row['status'] for row in my_posts.json()}
    assert status_by_id[p1.json()['id']] == 'Approved'
    assert status_by_id[p2.json()['id']] == 'Rejected'
    assert status_by_id[p3.json()['id']] == 'Pending'

    my_favs = client.get('/api/v1/me/favorites', headers=other_headers)
    assert my_favs.status_code == 200
    fav_ids = [row['id'] for row in my_favs.json()]
    assert fav_ids == [p1.json()['id']]

    # Unfavorite removes it from /me/favorites
    unfav = client.delete(
        f"/api/v1/posts/{p1.json()['id']}/interactions/Favorite",
        headers=other_headers,
    )
    assert unfav.status_code == 200
    assert client.get('/api/v1/me/favorites', headers=other_headers).json() == []
