from __future__ import annotations

import errno
import json
import math
import os
import pwd
import re
import select
import shutil
import socket
import stat
import struct
import subprocess
import sys
import tempfile
from collections.abc import Callable, Iterator, Mapping, Sequence
from contextlib import AbstractContextManager, ExitStack, contextmanager, nullcontext, suppress
from pathlib import Path
from threading import Event, Thread
from typing import TYPE_CHECKING
from urllib.parse import urlsplit

from . import codingtool, toolset, workfolder
from .refusal import Refusal

if TYPE_CHECKING:
    from .launcher import Trial

type Arg = str | Path
type Bind = tuple[Arg, Arg, bool]  # source, destination, writable
HOME = Path("/home/user")
_INSTALL = "sudo apt install bubblewrap socat"
_TOKEN_SETUP = ("claude setup-token\nSave the token in a private file outside the repository, for example "
                '$HOME/.config/arc-evals/trial-token, and export ARC_EVALS_TOKEN_FILE with that path')
_FIXED = {"HOME": str(HOME), "USER": "user", "LANG": "C.UTF-8", "LC_ALL": "C.UTF-8",
          "TZ": "UTC", "TERM": "dumb", "SHELL": "/bin/sh", "npm_config_offline": "true"}
_PROXY_URL = "http://127.0.0.1:3128"
_SYSTEM = tuple(map(Path, ("/usr", "/bin", "/sbin", "/lib", "/lib64", "/lib32", "/etc")))

_PAYLOAD = """
import ctypes, errno, json, os, resource, sys
ready, token, name, env, *argv = sys.argv[1:]
# the login's session keyring would be inherited with every key in it, so an empty one takes its place
keyctl = {"x86_64": 250, "aarch64": 219}.get(os.uname().machine)
if keyctl is None:
    raise SystemExit("No keyring system call number for " + os.uname().machine)
libc = ctypes.CDLL(None, use_errno=True)
if libc.syscall(keyctl, 1, None) < 0 and ctypes.get_errno() != errno.ENOSYS:
    raise SystemExit("Cannot leave the login's session keyring: " + os.strerror(ctypes.get_errno()))
# an account with core dumps off can't go above zero, and one without a limit reads as -1
core = 1 if resource.getrlimit(resource.RLIMIT_CORE)[1] else 0
resource.setrlimit(resource.RLIMIT_CORE, (core, core))
os.environ.update(json.loads(env))
if int(token) >= 0:
    with os.fdopen(int(token), "rb") as stream:
        os.environb[os.fsencode(name)] = stream.read()
os.write(int(ready), b"+")
os.close(int(ready))
os.execvpe(argv[0], argv, os.environ)
"""

_FORWARD = """
import os, socket, subprocess, sys, time
socat, *argv = sys.argv[1:]
forward = subprocess.Popen([socat, "TCP4-LISTEN:3128,bind=127.0.0.1,fork,reuseaddr",
                            "UNIX-CONNECT:/run/egress.sock"],
                           stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
for _ in range(100):
    try:
        with socket.create_connection(("127.0.0.1", 3128), timeout=0.05):
            break
    except OSError:
        if forward.poll() is not None:
            raise SystemExit("Egress forwarder stopped during setup")
        time.sleep(0.02)
else:
    raise SystemExit("Egress forwarder did not start")
os.execv(argv[0], argv)
"""

_PROXY = """
import asyncio, runpy, socket, sys
script, fd, *hosts = sys.argv[1:]
runner = runpy.run_path(script)
policy = runner["Policy"](frozenset(hosts))

async def serve():
    active = 0
    async def client(reader, writer):
        nonlocal active
        if active >= runner["MAX_CONNECTIONS"]:
            await runner["_reply_and_close"](writer, runner["_UNAVAILABLE"])
            return
        active += 1
        try:
            await runner["handle_client"](policy, reader, writer)
        finally:
            active -= 1
    sock = socket.socket(fileno=int(fd))
    async with await asyncio.start_unix_server(client, sock=sock, limit=runner["HEAD_LIMIT_BYTES"]) as server:
        print("READY unix allow=" + ",".join(hosts), flush=True)
        await server.serve_forever()

asyncio.run(serve())
"""


def _aliases(paths: set[Path]) -> set[Path]:
    # mountinfo gives the filesystem-relative source even when the mount has a different name
    def unescape(field: str) -> Path:
        return Path(re.sub(r"\\([0-7]{3})", lambda match: chr(int(match[1], 8)), field))

    mounts = [(row[2], unescape(row[3]), unescape(row[4]))
              for row in (line.split() for line in Path("/proc/self/mountinfo").read_text().splitlines())]
    regions = {(device, root) for device, root, target in mounts
               if any(target.is_relative_to(path) for path in paths) and root != Path("/")}
    for path in paths:
        parents = [(device, root, target) for device, root, target in mounts if path.is_relative_to(target)]
        device, root, target = max(reversed(parents), key=lambda row: len(row[2].parts))
        regions.add((device, root / path.relative_to(target)))
    aliases = set()
    for dev, hidden in regions:
        for device, root, target in mounts:
            if device != dev or not (hidden.is_relative_to(root) or root.is_relative_to(hidden)):
                continue
            alias = target / hidden.relative_to(root) if hidden.is_relative_to(root) else target
            try:
                actual = alias.stat().st_dev
            except (OSError, ValueError):
                continue
            if device == f"{os.major(actual)}:{os.minor(actual)}":
                aliases.add(alias)
    return aliases


def _hidden(private: Sequence[Path] = ()) -> list[Path]:
    home_dirs = {Path("/home"), Path("/root"), Path("/var/home"), Path.home()}
    with suppress(KeyError):
        home_dirs.add(Path(pwd.getpwuid(os.geteuid()).pw_dir))
    placeholders = {"/", "/bin", "/dev", "/usr/bin", "/usr/sbin"}
    home_dirs.update(Path(user.pw_dir) for user in pwd.getpwall() if user.pw_dir and user.pw_dir not in placeholders)
    for key in ("XDG_CONFIG_HOME", "XDG_DATA_HOME", "XDG_STATE_HOME", "XDG_CACHE_HOME", "XDG_RUNTIME_DIR", "GNUPGHOME"):
        if (path := Path(os.environ.get(key, ""))).is_absolute():
            home_dirs.add(path)
    homes = {p.resolve() for p in (*home_dirs, *private, workfolder.REPOSITORY, workfolder.root()) if p.is_dir()}
    hidden = homes | _aliases(homes)
    hidden.update(Path(p).resolve() for p in
                  ("/run", "/var/run", "/tmp", "/var/tmp", "/mnt", "/media", "/sys", "/etc/claude-code")
                  if Path(p).is_dir())
    if Path("/") in hidden:
        raise Refusal("A home is mounted over the machine root", "Run the batch on a host with separate homes")
    return sorted(path for path in hidden if not any(parent in hidden for parent in path.parents))


def _pin(path: Path, hidden: list[Path]) -> list[Bind]:
    return [(path, alias, False) for alias in dict.fromkeys((path.resolve(), path))
            if any(alias.is_relative_to(parent) for parent in hidden)]


def _python_pins(path: Path, hidden: list[Path], venv: Path | None = None) -> list[Bind]:
    pins = []
    while True:
        if venv is None or not path.is_relative_to(venv):
            pins += _pin(path, hidden)
            for alias in {path, path.resolve()}:
                lib = alias.parent.parent / "lib"
                for pattern in ("python[0-9]*", "libpython*.so*"):
                    for item in lib.glob(pattern):
                        pins += _pin(item, hidden)
        if not path.is_symlink():
            return list(dict.fromkeys(pins))
        path = Path(os.path.abspath(path.parent / path.readlink()))


def _tools(tools: toolset.Toolset | None, hidden: list[Path]) -> tuple[list[Bind], list[Arg]]:
    pins = []
    links = []
    if node := shutil.which("node"):
        executable = Path(node).absolute()
        distribution = executable.resolve().parent.parent
        if (distribution / "lib/node_modules/npm").is_dir():
            pins += _pin(distribution / "lib/node_modules/npm", hidden)
        for name in ("node", "npm", "npx"):
            path = executable.with_name(name)
            if not path.is_file():
                continue
            resolved = path.resolve()
            pins += _pin(resolved, hidden)
            if path.is_symlink() and any(path.is_relative_to(parent) for parent in hidden):
                links += ["--symlink", resolved, path]
    if tools:
        pins += _pin(tools.folder, hidden) + _python_pins(tools.python, hidden, tools.folder)
    return list(dict.fromkeys(pins)), links


def _base(bwrap: str, hidden: list[Path], binds: Sequence[Bind], cwd: Arg, *, net: bool = False) -> list[Arg]:
    args = [bwrap, "--unshare-user", "--unshare-ipc", "--unshare-pid", "--new-session", "--die-with-parent",
            "--ro-bind", "/", "/", "--dev", "/dev", "--proc", "/proc", "--clearenv"]
    if not net:
        args += ["--unshare-net"]
    for path in hidden:
        args += ["--tmpfs", path]
    args += ["--dir", HOME, "--dir", "/run/user"]
    for source, target, writable in binds:
        args += ["--bind" if writable else "--ro-bind", source, target]
    return args + ["--chdir", cwd]


def _nested(bwrap: str) -> list[str]:
    return [bwrap, "--unshare-user", "--unshare-pid", "--die-with-parent", "--bind", "/", "/",
            "--dev", "/dev", "--proc", "/proc"]


def role_box(bwrap: str, binds: Sequence[Bind], cwd: Path, *, runtime: bool) -> list[str]:
    """make a fresh mount and process view within the trial's filtered network"""
    args = [bwrap, "--unshare-user", "--unshare-ipc", "--unshare-pid", "--die-with-parent",
            "--new-session", "--dev", "/dev", "--proc", "/proc"]
    for path in _SYSTEM:
        args += ["--ro-bind-try", str(path), str(path)]
    mounts, links = _tools(None, [Path("/")]) if runtime else ([], [])
    if runtime:
        mounts += _python_pins(Path(sys.executable).absolute(), [Path("/")])
    for source, target, writable in [*binds, *mounts]:
        if not any(Path(target).is_relative_to(path) for path in _SYSTEM):
            args += ["--bind" if writable else "--ro-bind", str(source), str(target)]
    for index in range(0, len(links), 3):
        flag, source, target = links[index:index + 3]
        if not any(Path(target).is_relative_to(path) for path in _SYSTEM):
            args += [flag, str(source), str(target)]
    return args + ["--chdir", str(cwd), "--"]


def check() -> tuple[str, str]:
    """require the Linux sandbox tools and working nested user namespaces"""
    if os.getuid() == 0:
        raise Refusal("The sandbox requires an unprivileged account", "su - your-login")
    binaries = [shutil.which(name) for name in ("bwrap", "socat")]
    for path, name in zip(binaries, ("bubblewrap (bwrap)", "socat"), strict=True):
        if path is None:
            raise Refusal(f"Missing {name}", _INSTALL)
    bwrap, socat = (str(Path(path).resolve()) for path in binaries)
    nested = _nested(bwrap)
    args = _base(bwrap, [Path("/tmp"), Path("/run"), Path("/home")], [(bwrap, bwrap, False)], HOME)
    try:
        result = subprocess.run(
            [*args, "--setenv", "HOME", HOME, "--", *nested, "--", *nested, "--", "/usr/bin/true"], env={},
            stdin=subprocess.DEVNULL, capture_output=True, timeout=5,
        )
        if result.returncode == 0:
            return bwrap, socat
        detail = result.stderr.decode(errors="replace").strip() or f"status {result.returncode}"
    except (OSError, subprocess.TimeoutExpired) as error:
        detail = str(error)
    raise Refusal(f"Nested bubblewrap could not start ({detail})",
                  f"{_INSTALL}\nUse a Linux host that permits nested unprivileged user namespaces")


def _token() -> bytes:
    path = os.environ.get("ARC_EVALS_TOKEN_FILE")
    if not path:
        raise Refusal("Set ARC_EVALS_TOKEN_FILE to the trial token file", _TOKEN_SETUP)
    try:
        with os.fdopen(os.open(path, os.O_PATH), "rb") as entry:
            info = os.fstat(entry.fileno())
            if not stat.S_ISREG(info.st_mode):
                raise Refusal("The trial token must be a regular file", _TOKEN_SETUP)
            if info.st_uid != os.getuid():
                raise Refusal("The trial token file must be owned by the current user", _TOKEN_SETUP)
            if info.st_mode & 0o066:
                raise Refusal("Other users can read or write the trial token file", 'chmod 600 "$ARC_EVALS_TOKEN_FILE"')
            opened = Path(f"/proc/self/fd/{entry.fileno()}")
            if opened.resolve().is_relative_to(workfolder.REPOSITORY):
                raise Refusal("The trial token file is inside the repository", _TOKEN_SETUP)
            with opened.open("rb") as stream:
                token = stream.read(4097).strip()
    except OSError as error:
        raise Refusal("Cannot open the trial token file", _TOKEN_SETUP) from error
    if not token or len(token) > 4096 or any(byte in token for byte in (b"\0", b"\r", b"\n")):
        raise Refusal("The trial token is empty or invalid", _TOKEN_SETUP)
    return token


def _token_masks(hidden: list[Path], binds: Sequence[Bind]) -> list[Bind]:
    if not (configured := os.environ.get("ARC_EVALS_TOKEN_FILE")):
        return []
    path = Path(configured).resolve()
    if not path.is_file():
        return []
    aliases = _aliases({path}) | {path}
    masks = [(Path("/dev/null"), alias, False) for alias in aliases if not any(alias.is_relative_to(p) for p in hidden)]
    for src, dest, _ in binds:
        for alias in aliases:
            if alias.is_relative_to(root := Path(src).resolve()):
                masks.append((Path("/dev/null"), Path(dest) / alias.relative_to(root), False))
    return masks


def _stop(process: subprocess.Popen[bytes]) -> None:
    if process.poll() is None:
        process.kill()
    process.wait(timeout=5)


@contextmanager
def _pipe(data: bytes | None = None) -> Iterator[tuple[int, int]]:
    reader, writer = os.pipe()
    try:
        if data is not None:
            try:
                os.write(writer, data)
            finally:
                os.close(writer)
                writer = -1
        yield reader, writer
    finally:
        os.close(reader)
        if writer != -1:
            os.close(writer)


def _offline_filter() -> bytes:
    # a network namespace still sees pathname Unix sockets on readable mounts
    arch, calls = {
        "x86_64": (0xc000003e, (42, 44, 46, 307, 425)),
        "aarch64": (0xc00000b7, (203, 206, 211, 269, 425)),
    }[os.uname().machine]
    kill, deny, allow = 0x80000000, 0x00050000 | errno.EPERM, 0x7fff0000
    # check the syscall ABI, then block connect, sendto, sendmsg, sendmmsg and io_uring_setup
    instructions = [(0x20, 0, 0, 4), (0x15, 1, 0, arch), (0x06, 0, 0, kill),
                    (0x20, 0, 0, 0), (0x35, 0, 1, 0x40000000), (0x06, 0, 0, kill)]
    for syscall in calls:
        instructions += [(0x15, 0, 1, syscall), (0x06, 0, 0, deny)]
    instructions.append((0x06, 0, 0, allow))
    return b"".join(struct.pack("=HBBI", *instruction) for instruction in instructions)


@contextmanager
def _start(args: Sequence[Arg], timeout: float, ready: int, fds: tuple[int, ...],
           proxy: subprocess.Popen[bytes] | None = None) -> Iterator[subprocess.Popen[bytes]]:
    try:
        process = subprocess.Popen(args, env={}, stdin=subprocess.PIPE,
                                   stdout=subprocess.PIPE, stderr=subprocess.PIPE, pass_fds=fds)
    except OSError as error:
        raise Refusal(f"Cannot start bubblewrap: {error}", _INSTALL) from error

    def watch() -> None:
        try:
            process.wait(timeout=timeout)
        except subprocess.TimeoutExpired:
            _stop(process)
        finally:
            if proxy is not None:
                _stop(proxy)

    watcher = Thread(target=watch, daemon=True)
    watcher.start()
    with process:
        try:
            if not select.select([ready], [], [], min(5, timeout))[0] or os.read(ready, 1) != b"+":
                _stop(process)
                detail = process.stderr.read().decode(errors="replace").strip()
                raise Refusal(f"Sandbox could not start ({detail or 'no ready signal'})", _INSTALL)
            yield process
        finally:
            _stop(process)
            watcher.join(timeout=6)


@contextmanager
def _run(argv: Sequence[Arg], *, bwrap: str, binds: Sequence[Bind], cwd: Arg, env: Mapping[str, str],
         tools: toolset.Toolset | None, timeout: float, token: bytes = b"", socat: str = "",
         proxy: subprocess.Popen[bytes] | None = None, trial: Trial | None = None) -> Iterator[subprocess.Popen[bytes]]:
    if not (0 < timeout < math.inf):
        raise ValueError("A sandbox requires a finite positive timeout")
    hidden = _hidden() if trial is None else _hidden([*trial.private, tools.folder])
    python = Path(sys.executable).absolute()
    pins, links = _tools(tools if trial is None else None, hidden)
    pins += _python_pins(python, hidden)
    if socat:
        pins += _pin(Path(socat), hidden) + _pin(Path(bwrap), hidden)
    path = [str(HOME / ".local/lib/arc/node_modules/.bin"), "/usr/bin", "/bin"]
    if node := shutil.which("node"):
        path.insert(1, str(Path(node).absolute().parent))
    env = {"PATH": ":".join(path), **env, **_FIXED}
    env.pop(codingtool.SIGN_IN, None)
    if trial is not None:
        pins += _python_pins(tools.python, hidden, tools.folder)
        binds = [*binds, *trial.mounts(tools, bwrap, ":".join(path))]
    mounts = sorted([*pins, *binds], key=lambda bind: len(Path(bind[1]).parts))
    with _pipe() as (ready, ready_out), _pipe(token) as (token_in, _), \
            _pipe(None if socat else _offline_filter()) as (seccomp, _):
        base = [*_base(bwrap, hidden, [*mounts, *_token_masks(hidden, mounts)], cwd), *links]
        payload = ["--", python, "-Ic", _PAYLOAD,
                   str(ready_out), str(token_in if token else -1), codingtool.SIGN_IN, json.dumps(env), *argv]
        if socat:
            # its own process namespace keeps the workload away from the forwarder
            base += ["--", python, "-Ic", _FORWARD, socat, *_nested(bwrap)]
        fds = (ready_out, token_in) if token else (ready_out,)
        if not socat:
            base += ["--seccomp", str(seccomp)]
            fds += (seccomp,)
        with _start([*base, *payload], timeout, ready, fds, proxy) as process:
            yield process


@contextmanager
def offline(argv: Sequence[Arg], *, binds: Sequence[Bind] = (), cwd: Arg = HOME,
            env: Mapping[str, str] | None = None, tools: toolset.Toolset | None = None,
            timeout: float = 60) -> Iterator[subprocess.Popen[bytes]]:
    """start a process with no network or trial token, then reap it on exit"""
    bwrap, _ = check()
    with _run(argv, bwrap=bwrap, binds=binds, cwd=cwd, env=env or {}, tools=tools, timeout=timeout) as process:
        yield process


@contextmanager
def _proxy(bwrap: str, tools: toolset.Toolset, endpoint: codingtool.Endpoint, log: Path,
           bridge: Path, token: bytes) -> Iterator[subprocess.Popen[bytes]]:
    hidden = _hidden()
    resolv = Path("/etc/resolv.conf").resolve()
    python = tools.python.resolve()
    binds = [*_pin(resolv, hidden), *_pin(tools.proxy, hidden), *_python_pins(python, hidden)]
    args = _base(bwrap, hidden, binds, HOME, net=True)
    with socket.socket(socket.AF_UNIX) as listener, log.open("ab", buffering=0) as output:
        listener.bind(os.fspath(bridge))
        listener.listen()
        with subprocess.Popen([*args, "--", python, "-Ic", _PROXY, tools.proxy,
                               str(listener.fileno()), *endpoint.hosts], env={}, pass_fds=(listener.fileno(),),
                              stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT) as process:
            listener.close()
            ready = Event()

            def collect() -> None:
                try:
                    for line in process.stdout:
                        output.write(line.replace(token, b"[redacted]"))
                        if line.startswith(b"READY "):
                            ready.set()
                except OSError:
                    _stop(process)
                    ready.set()

            collector = Thread(target=collect, daemon=True)
            collector.start()
            try:
                if not ready.wait(5) or process.poll() is not None:
                    raise Refusal("Egress proxy did not start", f"Check {log} and run {toolset.INSTALL}")
                yield process
            finally:
                _stop(process)
                collector.join(timeout=5)


class Held(Exception):
    """a stop that came before the process was started"""


@contextmanager
def filtered(argv: Sequence[Arg], *, binds: Sequence[Bind] = (), cwd: Arg = HOME,
             endpoint: codingtool.Endpoint = codingtool.DEFAULT_ENDPOINT, log: Arg,
             env: Mapping[str, str] | None = None, tools: toolset.Toolset | None = None,
             timeout: float = 60, probe: bool = False, trial: Trial | None = None,
             admit: Callable[[], AbstractContextManager] = nullcontext) -> Iterator[subprocess.Popen[bytes]]:
    """start a process with the trial token and access to the endpoint through the proxy, once admit lets it"""
    bwrap, socat = check()
    if probe:
        address = urlsplit(endpoint.base_url or "")
        if address.scheme != "http" or address.hostname != "127.0.0.2" or endpoint.hosts != (address.netloc,):
            raise ValueError("A tool probe requires the loopback stand-in")
        token = b"made-up-tool-inventory-token"
    else:
        token = _token()
    tools = tools or toolset.check()
    trial_env = {**(env or {}), **codingtool.environment(endpoint)}
    trial_env.update({key: _PROXY_URL for key in ("HTTP_PROXY", "HTTPS_PROXY", "http_proxy", "https_proxy")})
    trial_env.update(NO_PROXY="127.0.0.1,localhost", no_proxy="127.0.0.1,localhost")
    with tempfile.TemporaryDirectory(prefix="arc-evals-", dir="/tmp") as folder:
        bridge = Path(folder) / "proxy.sock"
        with _proxy(bwrap, tools, endpoint, Path(log), bridge, token) as proxy, ExitStack() as running:
            with admit():
                process = running.enter_context(
                    _run(argv, bwrap=bwrap, binds=[*binds, (bridge, "/run/egress.sock", False)], cwd=cwd,
                         env=trial_env, tools=tools, timeout=timeout, token=token, socat=socat,
                         proxy=proxy, trial=trial))
            bridge.unlink()
            bridge.parent.rmdir()
            yield process
