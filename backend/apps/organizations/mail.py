"""Mail through the server an Admin sets up in Settings > Organization.

Email is optional and used for two things only: invitations and password
resets. Without it an Admin copies the link and sends it themselves, so
nothing here may stop the work it belongs to.
"""

import logging

from django.conf import settings
from django.core.mail import EmailMessage
from django.core.mail.backends.base import BaseEmailBackend
from django.core.mail.backends.console import EmailBackend as ConsoleBackend
from django.core.mail.backends.smtp import EmailBackend as SmtpBackend

from apps.ai.crypto import decrypt

from .models import EmailSettings

logger = logging.getLogger(__name__)

SEND_TIMEOUT_SECONDS = 15


def email_is_set_up() -> bool:
    return EmailSettings.objects.exists()


def smtp_connection(email_settings, *, fail_silently=False) -> SmtpBackend:
    security = email_settings.security
    return SmtpBackend(
        host=email_settings.host,
        port=email_settings.port,
        username=email_settings.username or None,
        password=decrypt(email_settings.encrypted_password) or None,
        use_tls=security == EmailSettings.Security.STARTTLS,
        use_ssl=security == EmailSettings.Security.TLS,
        timeout=SEND_TIMEOUT_SECONDS,
        fail_silently=fail_silently,
    )


class OrganizationEmailBackend(BaseEmailBackend):
    """Django's mail goes through the organization's own server.

    With none set up, development prints the message and production drops it.
    """

    def send_messages(self, email_messages):
        email_settings = EmailSettings.objects.first()
        if email_settings is None:
            if settings.DEBUG:
                return ConsoleBackend().send_messages(email_messages)
            logger.info("Email is not set up; nothing was sent.")
            return 0
        for message in email_messages:
            message.from_email = email_settings.from_address
        return smtp_connection(
            email_settings, fail_silently=self.fail_silently
        ).send_messages(email_messages)


def try_to_send(*, subject: str, body: str, to: str) -> str:
    """Send one message. Returns why it wasn't sent, or "" when it was."""
    if not email_is_set_up():
        return "Email is not set up."
    try:
        EmailMessage(subject=subject, body=body, to=[to]).send()
    except Exception:
        # The mail server decides what goes wrong here, and an invitation is
        # already saved. The cause goes to the log.
        logger.exception("An email could not be sent")
        return "Email could not be sent."
    return ""
