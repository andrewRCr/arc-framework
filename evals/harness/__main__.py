import argparse
import sys
from pathlib import Path

from . import arcbuild, batch, coverage, toolset
from .refusal import Refusal


def main() -> int:
    parser = argparse.ArgumentParser(prog="python3 -m evals.harness")
    commands = parser.add_subparsers(required=True)
    commands.add_parser("install", help="install the locked tool set").set_defaults(run=toolset.install)
    build = commands.add_parser("build", help="build and install ARC from a named commit")
    build.add_argument("commit")
    build.set_defaults(run=lambda: print(arcbuild.build(args.commit).install))
    run = commands.add_parser("run")
    run.add_argument("scenarios", nargs="+")
    run.add_argument("--commit", required=True)
    run.add_argument("--cap", type=int)
    run.add_argument("--time-limit", type=float)
    run.add_argument("--rehearsal", action="store_true")
    run.add_argument("--first-trial", action="store_true")
    run.add_argument("--parallel", type=int, default=1)
    run.add_argument("--name")
    run.set_defaults(run=lambda: print(batch.show(batch.run(
        args.scenarios, commit=args.commit, cap=args.cap, time_limit=args.time_limit, name=args.name,
        rehearsal=args.rehearsal, first_trial=args.first_trial, parallel=args.parallel,
    ))))
    resume = commands.add_parser("resume")
    resume.add_argument("batch")
    resume.add_argument("--cap", type=int)
    resume.set_defaults(run=lambda: (batch.resume(args.batch, cap=args.cap), print(batch.show(args.batch))))
    drop = commands.add_parser("drop")
    drop.add_argument("batch")
    drop.add_argument("run_name")
    drop.add_argument("--reason", required=True)
    drop.set_defaults(run=lambda: batch.drop(args.batch, args.run_name, reason=args.reason))
    show = commands.add_parser("show")
    show.add_argument("batch")
    show.set_defaults(run=lambda: print(batch.show(args.batch)))
    read = commands.add_parser("read")
    read.add_argument("batch")
    read.set_defaults(run=lambda: print(batch.read(args.batch)))
    findings = commands.add_parser("review-findings")
    findings.add_argument("batch")
    findings.add_argument("selector")
    findings.add_argument("folder", type=Path)
    findings.add_argument("--true", type=Path)
    findings.set_defaults(run=lambda: print(batch.review_findings(args.batch, args.selector, args.folder, args.true)))
    commands.add_parser("coverage", help="measure the shipped passage map").set_defaults(run=coverage.run)
    args = parser.parse_args()
    try:
        result = args.run()
    except Refusal as error:
        print(error, file=sys.stderr)
        return 2
    return result if args.run is coverage.run else 0


if __name__ == "__main__":
    sys.exit(main())
