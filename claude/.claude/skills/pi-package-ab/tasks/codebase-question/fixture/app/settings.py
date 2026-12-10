import os

ENV_PREFIX = "ORBIT"


def env_name(component: str, key: str) -> str:
    return f"{ENV_PREFIX}_{component.upper()}_{key.upper()}"


def setting(component: str, key: str, default):
    raw = os.environ.get(env_name(component, key))
    return type(default)(raw) if raw is not None else default


# Legacy name, no longer read by anything.
HTTP_TIMEOUT = float(os.environ.get("HTTP_TIMEOUT", "30"))
