import posixpath
import re
from pathlib import Path

from evals.harness import arcbuild, reviewcase, sandbox, workfolder
from evals.harness.refusal import Refusal

_ARC = "packages/arc-framework/arc"
_METHODS = "system/methods"
_BUILD = Path("/run/review-build")
# a label on its own is a link where the text defines it, and the definition itself is none
_LINK = r"\[([^\[\]]+)\](?:\[([^\[\]]*)\]|\(([^\s)]+)(?:\s+\"[^\"]*\")?\))?"
_DEFINITION = re.compile(r"^ {0,3}\[([^\[\]]+)\]:\s+(\S+)", re.M)
# texts the rubrics mention for the author, and the method whose prompt this script fills
_NOT_APPLIED = {"adversarial-review.md", "disposition-report.md", "DEV-RULES.ARC.md", "resolve-planning-depth.md",
                "template-adr.md"}


def _label(text: str) -> str:
    # Markdown matches a label without its case or line breaks
    return " ".join(text.split()).casefold()


def _links(text: str) -> dict[str, str]:
    return {_label(name): link for name, link in _DEFINITION.findall(text)}


def _fence(text: str, label: str, language: str) -> str:
    match = re.search(rf"^\*\*{label}:\*\*\s*\n(?:(?!^\*\*|^```).)*?^```{language}\n(.*?)\n```", text, re.M | re.S)
    if not match:
        raise ValueError(f"adversarial-review.md lacks its {label}")
    return match[1]


def _orientation(repo: Path, commit: str, prefix: str, name: str) -> tuple[str, str]:
    for directory in ("agent-briefs", "briefs"):
        path = f"{prefix}/reference/{directory}/AGENT-BRIEF.{name}.md"
        try:
            text = reviewcase.blob(repo, commit, path).decode().strip()
        except Refusal:
            continue
        if not text:
            raise ValueError(f"{path} is empty at {commit}")
        return path, text
    raise ValueError(f"{commit} lacks AGENT-BRIEF.{name}.md")


def _plan(case: reviewcase.Case, build: arcbuild.Build) -> tuple[str, list[str]]:
    texts = {}

    def shipped(path: str) -> str:
        if path not in texts:
            text = reviewcase.blob(build.source, build.commit, f"{_ARC}/{path}").decode().strip()
            if not text:
                raise ValueError(f"{_ARC}/{path} is empty at {build.commit}")
            texts[path] = text
        return texts[path]

    planning = shipped(f"{_METHODS}/planning-review.md")
    section = planning.partition("### Independent offer\n")[2].split("\n### ", 1)[0]
    selection = re.search(r"^- spec:\s+(.*(?:\n  [^\n]+)*)", section, re.M)
    if not selection:
        raise ValueError("planning-review.md lacks the independent specification rubric")
    links = _links(planning)

    def rubric_name(match: re.Match[str]) -> str:
        label, key, inline = match.groups()
        if link := inline or links.get(_label(key or label)):
            key = f"link-{match.start()}"
            links[key] = link
        return match[0] if key is None else key or label

    names = re.sub(_LINK, rubric_name, selection[1])
    names = " ".join(names.split()).rstrip(".;").removesuffix(" at the resolved form")
    rubric, named = {}, []
    mentioned = {}

    def include(path: str) -> None:
        if path in rubric:
            return
        filename, _, heading = path.partition("#")
        text = shipped(filename)
        if heading:
            match = re.search(rf"^(#+) {re.escape(heading.replace('-', ' '))}\n.*?(?=^\1 |\Z)", text,
                              re.M | re.S | re.I)
            if not match:
                raise ValueError(f"{filename} lacks heading {heading}")
            text = match[0].strip()
        rubric[path] = text
        body = text.partition(".default\n")[2]
        # a section's labels are defined at the end of its file
        refs = _links(shipped(filename))
        for label, key, inline in re.findall(_LINK, _DEFINITION.sub("", body or text)):
            if link := inline or refs.get(_label(key or label)):
                target = posixpath.normpath(posixpath.join(posixpath.dirname(filename), link))
                mentioned.setdefault(target.partition("#")[0], f"{filename} mentions {label}")
        verbs = r"\bRun|\bUse|\bDelegate[^.\n]*? to|\bagainst|\bby(?= \[what a draft holds)"
        for match in re.finditer(rf"(?:{verbs})\s+{_LINK}", body):
            label, key, inline = match.groups()
            link = inline or refs.get(_label(key or label))
            if not link:
                if key is None:
                    continue
                raise ValueError(f"{filename} lacks the reference for {label}")
            include(posixpath.normpath(posixpath.join(posixpath.dirname(filename), link)))

    for name in re.split(r",\s*(?:and\s+)?|\s+and\s+", names):
        name = name.strip("` ")
        if not re.fullmatch(r"[\w-]+", name):
            raise ValueError(f"Unrecognized specification rubric in planning-review.md: {name}")
        named.append(f"{_METHODS}/{links.get(name, name + '.md')}")
    for path in named:
        include(path)
    given = {path.partition("#")[0] for path in rubric}
    for path, mention in mentioned.items():
        if path.endswith(".md") and path not in given and posixpath.basename(path) not in _NOT_APPLIED:
            raise ValueError(f"{mention}, and nothing says whether a reviewer applies it")
    method = shipped(f"{_METHODS}/adversarial-review.md")
    template = _fence(method, "Prompt template", "text").replace(
        "Orientation (paths — read them directly", "Orientation (supplied below — read it")
    arc_path, arc = _orientation(build.source, build.commit, _ARC, "ARC")
    project_path, project = _orientation(workfolder.REPOSITORY, case.commit, ".arc", "PROJECT")
    contents = {
        "rubric": "\n".join(["Apply these rubrics, supplied below, at the detailed form.",
                             *(f"- .arc/{path}" for path in named),
                             "They send you to these texts, also supplied below. Use each where a rubric does.",
                             *(f"- .arc/{path}" for path in rubric if path not in named),
                             "Gate question: is this specification ready to build from?"]),
        "artifacts": "\n".join([f"- {case.target}", *(f"- {p} — {v}" for p, v in case.pointers.items())]),
        "orientation": f"- .arc/{arc_path.removeprefix(_ARC + '/')} and {project_path} are supplied below.",
        "report-schema": _fence(method, "Return schema", "yaml"),
    }

    def fill(match: re.Match[str]) -> str:
        key, default = match.groups()
        if key in contents:
            return contents.pop(key)
        if key in ("prior-findings", "authored-partition", "aggregate-evidence", "partition-map") and default:
            return default
        raise ValueError(f"Unsupported prompt field {key} in adversarial-review.md")

    prompt = re.sub(r'\{([a-z-]+)(?: \| "([^"]+)")?\}', fill, template)
    if contents:
        raise ValueError(f"adversarial-review.md lacks prompt fields {', '.join(contents)}")
    rubric[arc_path.removeprefix(_ARC + "/")] = arc
    rubric[project_path.removeprefix(".arc/")] = project
    sections = [f"--- .arc/{path} ---\n{text}" for path, text in rubric.items()]
    return "\n\n".join([prompt, *sections]), [arc_path, *(f"{_ARC}/{path}" for path in texts)]


def compose(case: reviewcase.Case, build: arcbuild.Build, root: Path) -> str:
    """compose a complete first-pass review prompt from the selected build and case"""
    try:
        if case.base is None:
            return _plan(case, build)[0]
        script = Path(reviewcase.__file__).with_name("local-brief.mjs")
        with sandbox.offline(["node", "--no-warnings", "--import", "tsx", "/run/local-brief.mjs", root,
                              case.base, case.commit], cwd=_BUILD,
                             binds=[(build.source, _BUILD, False), (script, "/run/local-brief.mjs", False)],
                             timeout=15) as process:
            out, err = process.communicate(timeout=17)
            if process.returncode or not out.strip():
                raise ValueError(err.decode(errors="replace").strip() or "Missing state.reviewerInstructions")
        context = ""
        if case.project and all((case.project / f"plan/{name}.md").is_file() for name in ("spec", "tasks")):
            context = "Use plan/spec.md and plan/tasks.md as context for the change.\n\n"
        return f"Review {case.target}.\n\n" + context + out.decode()
    except (OSError, ValueError) as error:
        raise Refusal(f"Cannot compose review brief from {build.commit}: {error}",
                      f"python3 -m evals.harness build {build.commit}") from error


def sources(case: reviewcase.Case, build: arcbuild.Build) -> list[str]:
    """name the shipped inputs at the build commit"""
    if case.base is None:
        return _plan(case, build)[1]
    return ["package.json", "package-lock.json", "packages/arc-framework/package.json", "packages/arc-framework/src"]
