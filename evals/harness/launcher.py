from dataclasses import dataclass
from pathlib import Path

from . import codingtool, sandbox, toolset

TRIAL = Path("/run/trial")
TOOLS = Path("/run/eval-tools")
ARC = sandbox.HOME / ".local/lib/arc"
_NETWORK_ENV = ("http_proxy", "https_proxy", "no_proxy", "HTTP_PROXY", "HTTPS_PROXY", "NO_PROXY")
_INHERIT = sorted({*sandbox._FIXED, *_NETWORK_ENV, *codingtool.SESSION_ENV,
                   *codingtool.environment(codingtool.DEFAULT_ENDPOINT)})


@dataclass(frozen=True)
class Trial:
    folder: Path
    project: Path
    install: Path

    @property
    def workspace(self) -> Path:
        return sandbox.HOME / self.project.name

    @property
    def private(self) -> tuple[Path, ...]:
        return self.folder, self.project, self.install

    def mounts(self, tools: toolset.Toolset, bwrap: str, path: str) -> list[sandbox.Bind]:
        """put the launcher and the original executable where the runner finds its SDK"""
        bundle = self.folder / "bundle"
        bundle.mkdir(exist_ok=True)
        program = TOOLS / tools.program.relative_to(tools.folder)
        real = program.with_name(program.name + "-real")
        version = program.with_suffix(".version")
        boxes = {}
        for role in ("agent", "person"):
            for name in ("home", "tmp"):
                (self.folder / role / name).mkdir(parents=True, exist_ok=True)
            inside = TRIAL / role
            binds = [(inside / "home", sandbox.HOME, True), (inside / "tmp", "/tmp", True), (real, real, False)]
            if role == "agent":
                binds += [(self.workspace, self.workspace, True), (ARC, ARC, False)]
            cwd = self.workspace if role == "agent" else Path("/tmp")
            boxes[role] = sandbox.role_box(bwrap, binds, cwd, runtime=role == "agent") + [str(real)]
        for name in (real.name, version.name):
            (bundle / name).touch()
        launch = bundle / program.name
        launch.write_text(f"""#!{TOOLS}/bin/python -I
import os
import subprocess
import sys
from pathlib import Path
agent = os.getcwd() == {str(self.workspace)!r}
if agent:
    states = Path({str(TRIAL / "states")!r})
    fault = states.with_name("snapshot-fault")
    if fault.exists():
        sys.exit("Could not keep project at start of agent turn")
    fault.touch()
    states.mkdir(exist_ok=True)
    snapshot = states / f"{{len(list(states.iterdir())):04d}}"
    subprocess.run(["cp", "-aT", "--", ".", snapshot], check=True, timeout=60)
    fault.unlink()
box = {boxes["agent"]!r} if agent else {boxes["person"]!r}
args = sys.argv[1:] if agent else [*sys.argv[1:], *{codingtool.NO_TOOLS!r}]
env = {{key: os.environ[key] for key in {_INHERIT!r} if key in os.environ}}
env.update(PATH={path!r} if agent else "/usr/bin:/bin", TMPDIR="/tmp")
os.execve(box[0], [*box, *args], env)
""")
        launch.chmod(0o755)
        return [(self.folder, TRIAL, True), (self.project, self.workspace, True), (self.install, ARC, False),
                (tools.folder, TOOLS, False), (bundle, program.parent, False),
                (tools.program, real, False), (tools.program.with_suffix(".version"), version, False)]
