import argparse
import sys

from . import arcbuild, toolset
from .refusal import Refusal


def main() -> int:
    parser = argparse.ArgumentParser(prog="python3 -m evals.harness")
    commands = parser.add_subparsers(required=True)
    commands.add_parser("install", help="install the locked tool set").set_defaults(run=toolset.install)
    build = commands.add_parser("build", help="build and install ARC from a named commit")
    build.add_argument("commit")
    build.set_defaults(run=lambda: print(arcbuild.build(args.commit).install))
    args = parser.parse_args()
    try:
        args.run()
    except Refusal as error:
        print(error, file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
