"""Who did something, and through what: for change logs and Activity lists."""

from dataclasses import dataclass

WEB = "web"


@dataclass(frozen=True)
class Actor:
    """A person, and the client they used: ``web``, or an authorized app's name."""

    user: object = None
    client: str = WEB
    # Apart from the name, which an app picks itself: one could call itself "web".
    through_app: bool = False

    @property
    def is_web(self) -> bool:
        return not self.through_app and self.client == WEB


# Precogly itself, such as the seed command.
SYSTEM = Actor(None, WEB)


@dataclass(frozen=True)
class AppCredential:
    """What ``request.auth`` holds for a call the MCP server makes in-process. It
    names the app as an OAuth access token does."""

    application: object = None


def is_through_app(request) -> bool:
    """An authorized app calls, directly or through the MCP server.

    Both credentials have an ``application``, also when it is empty. The
    browser's sign-in token has none.
    """
    return hasattr(getattr(request, "auth", None), "application")


def actor_of(request) -> Actor:
    """The person behind a request. "Claude Code" when an authorized app calls."""
    if not is_through_app(request):
        return Actor(request.user)
    name = getattr(request.auth.application, "name", "") or "app"
    return Actor(request.user, name[:100], through_app=True)
