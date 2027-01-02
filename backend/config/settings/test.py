"""Settings for the test suite: development, with a fast password hash.

The real one is slow on purpose. Most tests make people who sign in, so it took
nearly all of the time.
"""

from .development import *  # noqa: F403

PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]
