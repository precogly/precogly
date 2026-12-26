"""Production does not start with a key that others can know."""

import os
import subprocess
import sys

import pytest
from django.conf import settings


@pytest.mark.parametrize(
    ("secret_key", "starts"),
    [
        ("", False),
        ("too-short", False),
        ("django-insecure-change-me-in-production", False),
        ("django-insecure-dev-key-change-in-production", False),
        ("k3Jx9vQ2mZ7pL5tR8wY1nB4cF6hD0sGa", True),
    ],
)
def test_production_refuses_a_weak_secret_key(secret_key, starts):
    loaded = subprocess.run(
        [sys.executable, "-c", "import config.settings.production"],
        cwd=settings.BASE_DIR,
        env={**os.environ, "SECRET_KEY": secret_key},
        capture_output=True,
        text=True,
    )
    assert (loaded.returncode == 0) is starts, loaded.stderr
    assert starts or "Set SECRET_KEY" in loaded.stderr
