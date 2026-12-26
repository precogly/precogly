"""Who did something, and through what: for change logs and Activity lists."""

from dataclasses import dataclass

WEB = "web"


@dataclass(frozen=True)
class Actor:
    """A person, and the client they used: ``web``, or an authorized app's name."""

    user: object = None
    client: str = WEB

    @property
    def is_web(self) -> bool:
        return self.client == WEB


# Precogly itself, such as the seed command.
SYSTEM = Actor(None, WEB)


def actor_of(request) -> Actor:
    """The person behind a request. "Claude Code" when an authorized app calls."""
    application = getattr(request.auth, "application", None)
    client = (application.name or "app") if application is not None else WEB
    return Actor(request.user, client[:100])
