"""
Production settings for Precogly backend.
"""

from urllib.parse import urlsplit

from django.core.exceptions import ImproperlyConfigured

from config.stored_keys import stored_key

from .base import *  # noqa: F403

DEBUG = False

# The folder for keys nobody set: docker-compose.yml keeps it in a volume. Older
# copies of .env hold a key that is public on GitHub, which counts as none.
KEYS_DIR = env("KEYS_DIR", default="")  # noqa: F405
if KEYS_DIR:
    if not SECRET_KEY or SECRET_KEY.startswith("django-insecure"):  # noqa: F405
        SECRET_KEY = stored_key("secret_key", KEYS_DIR)
    if not AI_SECRET_KEY:  # noqa: F405
        AI_SECRET_KEY = stored_key("ai_secret_key", KEYS_DIR)

# Sign-ins, reset links and invitation links are all signed with this key, so
# whoever knows it can be anyone. The keys in this repository start with
# "django-insecure". Refused here, not in a check, so gunicorn won't start either.
if len(SECRET_KEY) < 32 or SECRET_KEY.startswith("django-insecure"):
    raise ImproperlyConfigured(
        "Set SECRET_KEY to a random value of at least 32 characters. Make one with: "
        'python3 -c "import secrets; print(secrets.token_urlsafe(50))"'
    )

# Without a list or an address, any name for this server works. Nothing here trusts
# the name in a request: emailed links use FRONTEND_URL, or the page an Admin has
# open (apps/core/address.py).
if not ALLOWED_HOSTS:  # noqa: F405
    ALLOWED_HOSTS = (
        [urlsplit(FRONTEND_URL).hostname, "localhost", "127.0.0.1"]  # noqa: F405
        if FRONTEND_URL  # noqa: F405
        else ["*"]
    )

# The HTTPS protections follow the address people open. The proxy in front that
# holds the certificate says in X-Forwarded-Proto that a request came over HTTPS.
# Someone who forges it only skips the redirect for themselves.
IS_HTTPS = FRONTEND_URL.startswith("https://")  # noqa: F405
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
SECURE_SSL_REDIRECT = IS_HTTPS
SECURE_HSTS_SECONDS = 31536000 if IS_HTTPS else 0  # 1 year
SECURE_HSTS_INCLUDE_SUBDOMAINS = IS_HTTPS
SECURE_HSTS_PRELOAD = IS_HTTPS
SESSION_COOKIE_SECURE = IS_HTTPS
CSRF_COOKIE_SECURE = IS_HTTPS
SECURE_CONTENT_TYPE_NOSNIFF = True
SECURE_BROWSER_XSS_FILTER = True
X_FRAME_OPTIONS = "DENY"

# Stricter CORS in production
CORS_ALLOW_ALL_ORIGINS = False

# No loopback model endpoints on an exposed deployment. An Admin saves the address,
# and a permissive policy would hand whoever gets hold of that account a request
# originating inside the network. A deployment that really does run its model on the
# same host sets AI_PROVIDER_URL_POLICY back to allow-loopback.
AI_PROVIDER_URL_POLICY = env.str(  # noqa: F405
    "AI_PROVIDER_URL_POLICY", default="deny-private"
)

# Logging
LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "formatters": {
        "verbose": {
            "format": "{levelname} {asctime} {module} {process:d} {thread:d} {message}",
            "style": "{",
        },
    },
    "handlers": {
        "console": {
            "class": "logging.StreamHandler",
            "formatter": "verbose",
        },
    },
    "root": {
        "handlers": ["console"],
        "level": "WARNING",
    },
    "loggers": {
        "django": {
            "handlers": ["console"],
            "level": "WARNING",
            "propagate": False,
        },
        "apps": {
            "handlers": ["console"],
            "level": "INFO",
            "propagate": False,
        },
    },
}
