import hashlib
import os
import pwd
import resource
import select
import shlex
import shutil
import signal
import socket
import subprocess
import sys
import tempfile
import time
import unittest
from contextlib import contextmanager, suppress
from pathlib import Path
from unittest.mock import patch

import support
from evals.harness import codingtool, refusal, sandbox, workfolder

PYTHON = "/usr/bin/python3"
TOKEN = b"made-up-sandbox-token-for-the-stand-in"
HOSTS = """
import http.client, os, sys
conn = http.client.HTTPConnection(os.environ["http_proxy"].split("//")[1], timeout=2)
try:
    conn.request("GET", "http://" + sys.argv[1] + "/health")
    print(conn.getresponse().status)
except OSError:
    print("unreachable")
"""
DIRECT = """
import socket, sys
for host, port in zip(sys.argv[1::2], sys.argv[2::2]):
    try:
        with socket.create_connection((host, int(port)), timeout=1):
            print("connected")
    except OSError:
        print("blocked")
"""


def commands():
    entries = {}
    for path in Path("/proc").glob("[0-9]*/cmdline"):
        with suppress(OSError):
            if data := path.read_bytes():
                entries[int(path.parent.name)] = data.split(b"\0")
    return entries


def descendants(root):
    """give the commands of the processes that root started, and none of another run's on the machine"""
    parents = {}
    for path in Path("/proc").glob("[0-9]*/stat"):
        with suppress(OSError):
            parents[int(path.parent.name)] = int(path.read_text().rpartition(")")[2].split()[1])
    found = {root}
    while more := {pid for pid, parent in parents.items() if parent in found} - found:
        found |= more
    return {pid: command for pid, command in commands().items() if pid in found - {root}}


class SandboxTests(unittest.TestCase):
    def setUp(self):
        self.folder = Path(self.enterContext(tempfile.TemporaryDirectory(dir="/tmp")))
        self.token = self.folder / "token"
        self.token.write_bytes(TOKEN + b"\n")
        self.token.chmod(0o600)
        self.log = self.folder / "proxy.log"
        self.enterContext(patch.dict(os.environ, ARC_EVALS_TOKEN_FILE=str(self.token)))

    @contextmanager
    def box(self, source, *args, endpoint=None, argv=None, **options):
        command = argv or [PYTHON, "-Ic", source, *map(str, args)]
        start = sandbox.offline if endpoint is None else sandbox.filtered
        if endpoint is not None:
            options.update(endpoint=endpoint, log=self.log)
        try:
            with start(command, **options) as process:
                yield process
        except refusal.Refusal as error:
            self.fail(str(error))

    def output(self, source, *args, **options):
        with self.box(source, *args, **options) as process:
            try:
                out, err = process.communicate(b"continue\n", timeout=15)
            except subprocess.TimeoutExpired:
                self.fail("Sandbox command did not finish")
            self.assertEqual(process.returncode, 0, err.decode(errors="replace"))
            return out.strip()

    def endpoint(self, server):
        return codingtool.Endpoint(server.url, (server.url.split("//")[1],))

    def machine(self, source, *, home=None, protected=False):
        harness = """
import os
import sys
from pathlib import Path
from evals.harness import sandbox, workfolder
binds = []
if sys.argv[2] == "True":
    workfolder.REPOSITORY = Path("/opt/checkout")
    os.environ["ARC_EVALS_HOME"] = "/opt/work"
    binds = [("/opt/work/selected", "/home/user/selected", False)]
with sandbox.offline(["/usr/bin/python3", "-Ic", sys.argv[1]], binds=binds) as process:
    out, err = process.communicate(timeout=5)
    sys.stdout.buffer.write(out)
    sys.stderr.buffer.write(err)
    sys.exit(process.returncode)
"""
        command = ["bwrap", "--ro-bind", "/", "/", "--dev", "/dev", "--proc", "/proc",
                   "--unshare-user", "--unshare-pid", "--die-with-parent", "--bind", self.folder, "/opt"]
        if home is not None:
            command += ["--bind", home, "/srv", "--setenv", "HOME", "/opt/unusual-home",
                        "--setenv", "XDG_CONFIG_HOME", "/opt/user-config"]
        result = subprocess.run([*command, sys.executable, "-c", harness, source, str(protected)],
                                capture_output=True, timeout=10)
        self.assertEqual(result.returncode, 0, result.stderr.decode(errors="replace"))
        return result.stdout.strip()

    def test_files(self):
        config = self.folder / "machine-config"
        config.mkdir()
        (config / "settings").write_text("machine")
        self.assertEqual(self.machine("""
import pathlib
config = pathlib.Path("/opt/machine-config")
assert (config / "settings").read_text() == "machine"
for name in ["settings", "new"]:
    try:
        (config / name).write_text("changed")
    except OSError:
        pass
    else:
        raise AssertionError(name)
print("read-only")
"""), b"read-only")
        self.assertEqual((config / "settings").read_text(), "machine")
        self.assertFalse((config / "new").exists())

    def test_homes(self):
        home = self.folder / "unusual-home"
        for folder in (home, self.folder / "user-config"):
            folder.mkdir()
            (folder / "private").write_text("hidden")
        self.assertEqual(self.machine("""
import os, pathlib
assert os.environ["HOME"] == "/home/user"
assert not os.listdir("/root")
for target in ("/opt/unusual-home/private", "/srv/private", "/opt/user-config/private"):
    assert not pathlib.Path(target).exists(), target
print("hidden")
""", home=home), b"hidden")

    def test_protected_storage(self):
        checkout = self.folder / "checkout"
        work = self.folder / "work"
        for root in (checkout, work):
            root.mkdir()
            (root / "private").write_text("hidden")
        (work / "selected").write_text("visible")
        with self.subTest("outer filesystem"):
            self.assertEqual(self.machine("""
from pathlib import Path
print(Path("/opt/checkout/private").exists(), Path("/opt/work/private").exists())
print(Path("/home/user/selected").read_text())
""", protected=True), b"False False\nvisible")
        with self.subTest("token resolves into checkout"):
            inside = checkout / "token"
            self.token.rename(inside)
            self.token.symlink_to(inside)
            with patch.object(workfolder, "REPOSITORY", checkout):
                self.assertIn("outside the repository", self.bad_token("inside the repository"))

    def test_caller_folders(self):
        home = self.folder / "role-home"
        home.mkdir()
        with support.serve({}) as server:
            for endpoint in (None, self.endpoint(server)):
                with self.subTest(endpoint=endpoint):
                    self.assertEqual(self.output("""
import os, pathlib
assert os.getcwd() == "/home/user"
pathlib.Path("writable").write_text("trial")
print("wrote")
""", endpoint=endpoint, binds=[(home, "/home/user", True)]), b"wrote")
                    self.assertEqual((home / "writable").read_text(), "trial")
                    (home / "writable").unlink()

    def test_pinned_node(self):
        bin_dir = self.folder / "bin"
        package = self.folder / "lib/node_modules/npm"
        bin_dir.mkdir()
        package.mkdir(parents=True)
        (bin_dir / "node").write_text("#!/bin/sh\n")
        (bin_dir / "node").chmod(0o755)
        (package / "companion").write_text("pinned")
        script = package / "npm-cli.js"
        script.write_text('#!/usr/bin/python3\nfrom pathlib import Path\n'
                          'print(Path(__file__).resolve().with_name("companion").read_text())\n')
        script.chmod(0o755)
        (bin_dir / "npm").symlink_to("../lib/node_modules/npm/npm-cli.js")
        with patch.dict(os.environ, PATH=f"{bin_dir}:{os.environ['PATH']}"):
            self.assertEqual(self.output("", argv=["npm"]), b"pinned")

    def test_environment(self):
        with support.serve({}) as server, patch.dict(os.environ, ANTHROPIC_API_KEY="outside"):
            for endpoint in (None, self.endpoint(server)):
                with self.subTest(endpoint=endpoint):
                    self.assertEqual(self.output("""
import os
assert "ANTHROPIC_API_KEY" not in os.environ
assert os.environ["LANG"] == "C.UTF-8"
assert os.environ["TZ"] == "UTC"
print(os.environ["TRIAL_OPTION"])
""", endpoint=endpoint, env={"TRIAL_OPTION": "inside"}), b"inside")

    def test_session_keyring(self):
        numbers = {"x86_64": (250, 248), "aarch64": (219, 217)}.get(os.uname().machine)
        if numbers is None:
            self.skipTest("No keyring system call numbers for this machine")
        search = """
import ctypes, sys
found = ctypes.CDLL(None).syscall(int(sys.argv[1]), 10, -3, b"user", b"arc-evals-test", 0)
print("found" if found > 0 else "absent")
"""
        # a login's session keyring is inherited, so the harness gets one of its own holding a made-up key
        harness = """
import ctypes, subprocess, sys
from evals.harness import sandbox
keyctl, add_key, search = int(sys.argv[1]), int(sys.argv[2]), sys.argv[3]
libc = ctypes.CDLL(None)
assert libc.syscall(keyctl, 1, None) > 0
assert libc.syscall(add_key, b"user", b"arc-evals-test", b"made-up", 7, -3) > 0
command = ["/usr/bin/python3", "-Ic", search, str(keyctl)]
print(subprocess.run(command, capture_output=True, text=True, timeout=5).stdout.strip())
with sandbox.offline(command) as process:
    print(process.communicate(timeout=5)[0].decode().strip())
"""
        result = subprocess.run([sys.executable, "-c", harness, *map(str, numbers), search],
                                capture_output=True, text=True, timeout=15)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(result.stdout.split(), ["found", "absent"])

    def test_core_dump_limit(self):
        # a lowered hard limit can't be raised again, so each one is set in a process of its own
        harness = """
import resource, sys
from evals.harness import sandbox
resource.setrlimit(resource.RLIMIT_CORE, (0, int(sys.argv[1])))
source = "import resource; print(*resource.getrlimit(resource.RLIMIT_CORE))"
with sandbox.offline(["/usr/bin/python3", "-Ic", source]) as process:
    print(process.communicate(timeout=5)[0].decode().strip())
"""
        for hard in {0, resource.getrlimit(resource.RLIMIT_CORE)[1]}:
            with self.subTest(hard=hard):
                result = subprocess.run([sys.executable, "-c", harness, str(hard)],
                                        capture_output=True, text=True, timeout=15)
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertEqual(result.stdout.split(), ["1", "1"] if hard else ["0", "0"])

    def test_missing_bubblewrap(self):
        self.missing_tool("bwrap", "socat", "bubblewrap")

    def test_missing_socat(self):
        self.missing_tool("socat", "bwrap", "socat")

    def missing_tool(self, missing, present, name):
        (self.folder / present).symlink_to(shutil.which(present))
        with patch.dict(os.environ, PATH=str(self.folder)):
            with self.assertRaisesRegex(refusal.Refusal, "^Missing " + name) as error:
                with sandbox.offline(["/usr/bin/true"]):
                    self.fail(f"Started without {missing}")
        self.assertIn("apt install", str(error.exception))

    def test_nested_refused(self):
        wrapper = self.folder / "bwrap"
        wrapper.write_text('#!/bin/sh\n[ "$HOME" = /home/user ] && exit 123\nexec '
                           + shlex.quote(shutil.which("bwrap")) + ' "$@"\n')
        wrapper.chmod(0o755)
        with patch.dict(os.environ, PATH=f"{self.folder}:{os.environ['PATH']}"):
            with self.assertRaisesRegex(refusal.Refusal, "[Nn]ested|inside") as error:
                with sandbox.offline(["/usr/bin/true"]):
                    self.fail("Started without nested bubblewrap")
        self.assertIn("user namespace", str(error.exception))
        self.assertIn("status 123", str(error.exception))

    def test_token_fd(self):
        source = """
import hashlib, os, sys
value = os.environ.get("CLAUDE_CODE_OAUTH_TOKEN")
print(hashlib.sha256(value.encode()).hexdigest() if value else "absent", flush=True)
sys.stdin.readline()
"""
        with patch.dict(os.environ, {codingtool.SIGN_IN: "from-the-host"}):
            self.assertEqual(self.output(source), b"absent")
        with support.serve({}) as server, self.box(source, endpoint=self.endpoint(server)) as process:
            self.assertTrue(select.select([process.stdout], [], [], 3)[0])
            self.assertEqual(process.stdout.readline().strip(), hashlib.sha256(TOKEN).hexdigest().encode())
            self.assertIsNone(process.poll())
            self.assertFalse(any(TOKEN in b"\0".join(cmd) for cmd in commands().values()))
            _, err = process.communicate(b"continue\n", timeout=5)
            self.assertEqual(process.returncode, 0, err.decode(errors="replace"))
            self.assertFalse(TOKEN in self.log.read_bytes(), "Proxy log contains the trial token")

    def test_token_permissions(self):
        self.token.chmod(0o644)
        self.assertIn("chmod 600", self.bad_token("read|private|permission"))

    def test_missing_token(self):
        for unset in (False, True):
            with self.subTest(unset=unset), patch.dict(os.environ):
                self.token.unlink(missing_ok=True)
                if unset:
                    del os.environ["ARC_EVALS_TOKEN_FILE"]
                self.assertIn("claude setup-token", self.bad_token("token"))

    def test_invalid_token_file(self):
        self.token.write_bytes(b" \n")
        self.bad_token("empty")
        self.token.unlink()
        os.mkfifo(self.token, 0o600)
        self.bad_token("regular file")

    def test_token_owner(self):
        account = pwd.getpwuid(os.getuid())
        with patch("os.getuid", return_value=account.pw_uid + 1):
            self.bad_token("owner|owned")

    def bad_token(self, pattern):
        with self.assertRaisesRegex(refusal.Refusal, pattern) as error:
            with sandbox.filtered(["/usr/bin/true"], log=self.log, endpoint=codingtool.Endpoint(None, ())):
                self.fail("Started with an invalid token")
        self.assertFalse(self.log.exists())
        return str(error.exception)

    def test_allow(self):
        with support.serve({}) as server:
            endpoint = self.endpoint(server)
            self.assertEqual(self.output("input()\n" + HOSTS, endpoint.hosts[0], endpoint=endpoint), b"200")
            self.assertIn(f"ALLOW {endpoint.hosts[0]} GET", self.log.read_text())
            self.assertEqual(len(server.requests), 1)

    def test_deny(self):
        with support.serve({}) as server, support.serve({}) as other:
            endpoint = self.endpoint(server)
            target = self.endpoint(other).hosts[0]
            self.assertEqual(self.output(HOSTS, target, endpoint=endpoint), b"403")
            self.assertIn(f"DENY {target} GET", self.log.read_text())
            self.assertEqual(other.requests, [])

    def test_proxy_log_redacts_token(self):
        with support.serve({}) as server:
            self.assertEqual(self.output(r"""
import os, socket
with socket.create_connection(("127.0.0.1", 3128), timeout=2) as client:
    secret = os.environb[b"CLAUDE_CODE_OAUTH_TOKEN"]
    client.sendall(b"CONNECT " + secret + b":80 HTTP/1.1\r\n\r\n")
    print(client.makefile("rb").readline().split()[1].decode())
""", endpoint=self.endpoint(server)), b"403")
            log = self.log.read_bytes()
            self.assertFalse(TOKEN in log, "Proxy log contains the trial token")
            self.assertIn(b"DENY [redacted]:80 CONNECT", log)

    def test_proxy_gone(self):
        with support.serve({}) as server:
            endpoint = self.endpoint(server)
            with self.box("input()\n" + HOSTS, endpoint.hosts[0], endpoint=endpoint) as process:
                proxies = [pid for pid, cmd in descendants(os.getpid()).items() if
                           b"egress_proxy.py" in b" ".join(cmd) and Path(os.fsdecode(cmd[0])).name.startswith("python")]
                self.assertEqual(len(proxies), 1)
                os.kill(proxies[0], signal.SIGKILL)
                out, _ = process.communicate(b"go\n", timeout=5)
                self.assertEqual(out.strip(), b"unreachable")
                self.assertEqual(server.requests, [])

    def test_filtered_requires_proxy(self):
        with support.serve({}) as server:
            endpoint = self.endpoint(server)
            self.assertEqual(self.output(DIRECT, *endpoint.hosts[0].split(":"), endpoint=endpoint), b"blocked")

    def test_offline(self):
        with support.serve({}) as server, socket.create_server(("127.0.0.1", 0)) as loopback:
            host, port = self.endpoint(server).hosts[0].split(":")
            self.assertEqual(self.output(DIRECT, host, port, *loopback.getsockname()), b"blocked\nblocked")

    def test_timeout(self):
        with self.box("", argv=["/usr/bin/sleep", "40"], timeout=0.5) as process:
            try:
                process.wait(timeout=3)
            except subprocess.TimeoutExpired:
                self.fail("Sandbox outlived its time limit")
            self.assertNotEqual(process.returncode, 0)

    def test_harness_killed(self):
        with support.serve({}) as server:
            endpoint = self.endpoint(server)
            source = """
import sys
from evals.harness import sandbox, codingtool
with sandbox.filtered(["/usr/bin/sleep", "40"], timeout=45, log=sys.argv[1],
                      endpoint=codingtool.Endpoint(sys.argv[2], (sys.argv[3],))) as process:
    process.wait(timeout=45)
"""
            with subprocess.Popen([sys.executable, "-c", source, self.log, server.url, endpoint.hosts[0]],
                                  stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                                  stderr=subprocess.PIPE) as harness:
                try:
                    deadline = time.monotonic() + 5
                    children = {}
                    while time.monotonic() < deadline and harness.poll() is None:
                        for pid, cmd in descendants(harness.pid).items():
                            if not cmd:
                                continue
                            name = Path(os.fsdecode(cmd[0])).name
                            if name == "sleep" and cmd[1:] == [b"40", b""]:
                                children["trial"] = pid
                            if name.startswith("socat") and b"UNIX-CONNECT" in b" ".join(cmd):
                                children["forwarder"] = pid
                            if name.startswith("python") and b"egress_proxy.py" in b" ".join(cmd):
                                children["proxy"] = pid
                        if len(children) == 3:
                            break
                        time.sleep(0.02)
                    self.assertEqual(set(children), {"proxy", "forwarder", "trial"})
                finally:
                    harness.kill()
                    harness.wait(timeout=3)
                try:
                    deadline = time.monotonic() + 3
                    while time.monotonic() < deadline and set(children.values()) & commands().keys():
                        time.sleep(0.02)
                    self.assertFalse(set(children.values()) & commands().keys(), children)
                finally:
                    for pid in set(children.values()) & commands().keys():
                        with suppress(ProcessLookupError):
                            os.kill(pid, signal.SIGKILL)

    def test_coding_tool(self):
        tools = support.installed_toolset()
        with support.serve({"default": ["The local stand-in answered."]}) as server:
            out = self.output("", endpoint=self.endpoint(server),
                              argv=[tools.program, "-p", "Say something", "--tools", ""])
            self.assertIn(b"The local stand-in answered.", out)
            calls = [request for request in server.requests if request.role == "default"]
            self.assertEqual(len(calls), 1)
            headers = {name.lower(): value for name, value in calls[0].headers.items()}
            self.assertTrue(headers.get("authorization", "").encode() == b"Bearer " + TOKEN)
            self.assertIn(b"ALLOW " + self.endpoint(server).hosts[0].encode() + b" POST", self.log.read_bytes())
