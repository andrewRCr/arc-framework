from dataclasses import dataclass

SIGN_IN = "CLAUDE_CODE_OAUTH_TOKEN"


@dataclass(frozen=True)
class Endpoint:
    base_url: str | None
    hosts: tuple[str, ...]


DEFAULT_ENDPOINT = Endpoint(None, ("api.anthropic.com:443", "platform.claude.com:443"))


def environment(endpoint: Endpoint) -> dict[str, str]:
    env = {
        "TELEMETRY_ENABLED": "false",
        "DISABLE_AUTOUPDATER": "1",
        "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC": "1",
        "ENABLE_CLAUDEAI_MCP_SERVERS": "false",
        "CLAUDE_CODE_DISABLE_AUTO_MEMORY": "1",
    }
    if endpoint.base_url is not None:
        env["ANTHROPIC_BASE_URL"] = endpoint.base_url
    return env
