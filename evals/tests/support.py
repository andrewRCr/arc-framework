from standin import Metered, StreamError, ToolCall, UsageLimit, serve

from evals.harness import arcbuild, toolset


def installed_toolset() -> toolset.Toolset:
    return toolset.check()


def head_build() -> arcbuild.Build:
    return arcbuild.current()
