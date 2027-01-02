"""Production makes its own keys, and never starts with one that others can know."""

import json
import os
import secrets
import subprocess
import sys

import pytest
from django.conf import settings

GOOD_KEY = secrets.token_urlsafe(50)
NAMES = ("SECRET_KEY", "AI_SECRET_KEY", "ALLOWED_HOSTS", "FRONTEND_URL")
SHOWN = (*NAMES, "SECURE_SSL_REDIRECT", "SECURE_HSTS_SECONDS", "SESSION_COOKIE_SECURE")


def load(**environment):
    """Start with these settings. Returns what they became, or the refusal."""
    # Empty rather than absent: a developer's own backend/.env fills in what is absent.
    unset = dict.fromkeys(NAMES, "")
    loaded = subprocess.run(  # noqa: S603
        [
            sys.executable,
            "-c",
            "import json, config.settings.production as p;"
            f"print(json.dumps({{n: getattr(p, n) for n in {SHOWN}}}))",
        ],
        cwd=settings.BASE_DIR,
        env={**os.environ, **unset, **environment},
        capture_output=True,
        text=True,
    )
    return json.loads(loaded.stdout) if loaded.returncode == 0 else loaded.stderr


@pytest.mark.parametrize(
    "secret_key",
    ["", "too-short", "django-insecure-dev-key-change-in-production"],
)
def test_production_refuses_a_weak_secret_key(secret_key):
    assert "Set SECRET_KEY" in load(SECRET_KEY=secret_key)


def test_it_makes_its_own_keys_once(tmp_path):
    folder = {"KEYS_DIR": str(tmp_path)}
    first = load(**folder)
    assert len(first["SECRET_KEY"]) > 50
    assert first["AI_SECRET_KEY"] not in ("", first["SECRET_KEY"])
    # Also for whoever still has the public key of an older .env.example.
    again = load(**folder, SECRET_KEY="django-insecure-dev-key-change-in-production")
    assert again == first
    assert {(path.stat().st_mode & 0o777) for path in tmp_path.iterdir()} == {0o600}
    assert load(**folder, SECRET_KEY=GOOD_KEY)["SECRET_KEY"] == GOOD_KEY
    assert "Set SECRET_KEY" in load(**folder, SECRET_KEY="too-short")


def test_https_follows_the_address():
    plain = load(SECRET_KEY=GOOD_KEY)
    assert plain["ALLOWED_HOSTS"] == ["*"]
    assert not plain["SECURE_SSL_REDIRECT"] and not plain["SESSION_COOKIE_SECURE"]
    assert not plain["SECURE_HSTS_SECONDS"]
    https = load(SECRET_KEY=GOOD_KEY, FRONTEND_URL="https://precogly.org.test:8443/")
    assert https["FRONTEND_URL"] == "https://precogly.org.test:8443"
    assert https["ALLOWED_HOSTS"][0] == "precogly.org.test"
    assert https["SECURE_SSL_REDIRECT"] and https["SESSION_COOKIE_SECURE"]
    assert https["SECURE_HSTS_SECONDS"]
