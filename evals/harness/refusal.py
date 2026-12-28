class Refusal(Exception):
    def __init__(self, cause: str, repair: str) -> None:
        super().__init__(f"{cause}\nRun: {repair}")
