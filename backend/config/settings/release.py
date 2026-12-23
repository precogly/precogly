"""Settings for the loopback-only release Compose install."""

from .base import env
from .production import *  # noqa: F403

# Pass connection fields separately so passwords need no URL escaping.
DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.postgresql",
        "HOST": "db",
        "NAME": env("POSTGRES_DB", default="precogly"),
        "USER": env("POSTGRES_USER", default="precogly"),
        "PASSWORD": env("POSTGRES_PASSWORD"),
    }
}

# Only the frontend is published, on 127.0.0.1 in the release Compose file.
SECURE_SSL_REDIRECT = False
SECURE_HSTS_SECONDS = 0
SESSION_COOKIE_SECURE = False
CSRF_COOKIE_SECURE = False
