from dataclasses import dataclass

from app.settings import setting


@dataclass
class Timeouts:
    connect: float
    read: float


def timeouts_for(profile: str) -> Timeouts:
    """Each client profile reads its own timeouts: <PREFIX>_<PROFILE>_CONNECT_TIMEOUT etc."""
    return Timeouts(
        connect=setting(profile, "connect_timeout", 5.0),
        read=setting(profile, "rd_timeout", 30.0),
    )


class HttpClient:
    def __init__(self, base_url: str, profile: str = "default"):
        self.base_url = base_url
        self.timeouts = timeouts_for(profile)
