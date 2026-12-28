import subprocess

from standin import Metered, StreamError, ToolCall, UsageLimit, serve

from evals.harness import arcbuild, toolset, workfolder


def installed_toolset() -> toolset.Toolset:
    return toolset.check()


def head_build() -> arcbuild.Build:
    """build this checkout's ARC, from the last commit that changed it so that other commits reuse the build"""
    found = subprocess.run(["git", "log", "-1", "--format=%H", "--", "packages", "package.json", "package-lock.json"],
                           cwd=workfolder.REPOSITORY, capture_output=True, text=True, check=True, timeout=30)
    return arcbuild.build(found.stdout.strip())
