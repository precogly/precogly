"""
Production settings for Precogly backend.
"""

from django.core.exceptions import ImproperlyConfigured

from .base import *  # noqa: F403

DEBUG = False

# Sign-ins, reset links and invitation links are all signed with this key, so
# whoever knows it can be anyone. The keys in this repository start with
# "django-insecure". Refused here, not in a check, so gunicorn won't start either.
if len(SECRET_KEY) < 32 or SECRET_KEY.startswith("django-insecure"):  # noqa: F405
    raise ImproperlyConfigured(
        "Set SECRET_KEY to a random value of at least 32 characters. Make one with: "
        'python3 -c "import secrets; print(secrets.token_urlsafe(50))"'
    )

# Security settings
SECURE_SSL_REDIRECT = True
SECURE_HSTS_SECONDS = 31536000  # 1 year
SECURE_HSTS_INCLUDE_SUBDOMAINS = True
SECURE_HSTS_PRELOAD = True
SECURE_CONTENT_TYPE_NOSNIFF = True
SECURE_BROWSER_XSS_FILTER = True
SESSION_COOKIE_SECURE = True
CSRF_COOKIE_SECURE = True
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
