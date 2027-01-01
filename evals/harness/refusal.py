import shlex


class Refusal(Exception):
    def __init__(self, cause: str, repair: str) -> None:
        super().__init__(f"{cause}\nRun: {repair}")


def fetch(*wanted: str, options: tuple[str, ...] = ()) -> str:
    """give the command that fetches these from origin, and nothing that they don't name"""
    # a clone's own fetch rules can map ARC's records onto the local ones, and a fetch would then replace them
    return shlex.join(["git", "fetch", "--no-tags", "--refmap=", *options, "--", "origin", *wanted])
