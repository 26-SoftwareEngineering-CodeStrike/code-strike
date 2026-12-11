#!/usr/bin/env python
"""Compares the POST compatibility routes with the PATCH routes they mirror.

Every student-side partial update has a POST route for the clients that cannot
send PATCH. The two routes must be the same operation: the same parameters,
the same request body, the same security and the same answers. This check
compares the generated OpenAPI document, which is what the two routes actually
expose to a client.

    python scripts/verify-planner-route-aliases.py
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "apps" / "server"))

from app.main import create_app  # noqa: E402

PAIRS = [
    ("/api/v1/planner/items/{item_id}", "patch", "/api/v1/planner/items/{item_id}/update", "post"),
    ("/api/v1/profiles/me", "patch", "/api/v1/profiles/me/update", "post"),
    ("/api/v1/posts/{post_id}", "patch", "/api/v1/posts/{post_id}/update", "post"),
    ("/api/v1/comments/{comment_id}", "patch", "/api/v1/comments/{comment_id}/update", "post"),
    ("/api/v1/competition-submissions/{submission_id}", "patch",
     "/api/v1/competition-submissions/{submission_id}/update", "post"),
    ("/api/v1/notifications/{notification_id}", "patch",
     "/api/v1/notifications/{notification_id}/update", "post"),
]


def main() -> int:
    spec = create_app().openapi()
    failures = 0

    print("POST compatibility routes against the PATCH routes they mirror")
    print("=" * 70)
    for patch_path, patch_method, post_path, post_method in PAIRS:
        patch = spec["paths"][patch_path][patch_method]
        post = spec["paths"][post_path][post_method]
        checks = {
            "parameters": patch.get("parameters") == post.get("parameters"),
            "request body": patch.get("requestBody") == post.get("requestBody"),
            "security": patch.get("security") == post.get("security"),
            "responses": set(patch["responses"]) == set(post["responses"]),
        }
        failed = [name for name, ok in checks.items() if not ok]
        failures += len(failed)
        print(f"{'PASS' if not failed else 'FAIL'}  {patch_method.upper():5s} {patch_path}")
        print(f"      {'POST ' + post_method.upper():5s} {post_path}")
        for name, ok in checks.items():
            print(f"      {name:<14} identical: {ok}")
        if failed:
            print(f"      differs on: {', '.join(failed)}")
            print(f"      PATCH body: {json.dumps(patch.get('requestBody'))[:300]}")
            print(f"      POST  body: {json.dumps(post.get('requestBody'))[:300]}")

    print()
    print("the timetable endpoint")
    print("=" * 70)
    timetable = spec["paths"]["/api/v1/planner/timetable"]["get"]
    print(f"  parameters : {json.dumps(timetable.get('parameters'))}")
    print(f"  security   : {json.dumps(timetable.get('security'))}")
    print(f"  responses  : {sorted(timetable['responses'])}")
    schema = spec["components"]["schemas"]["TimetableOut"]
    print(f"  fields     : {sorted(schema['properties'])}")

    print()
    print(f"RESULT: {'PASS' if failures == 0 else 'FAIL'} ({failures} difference(s))")
    return 0 if failures == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
