#!/usr/bin/env bash
# Validate Markdown link targets in worktree files or staged source content.
# Location: .arc/system/.internal/scripts/validate-links.sh
#
# Usage:
#   .arc/system/.internal/scripts/validate-links.sh [--staged] file1.md file2.md ...
#   --staged reads repository-relative source operands from the Git index.
#   Without it, source operands read the worktree, including ignored selections.
#
# Checks each markdown file for:
# - Inline links     [text](target)    — target resolves to an existing file
# - Reference defs   [ref]: target     — target resolves to an existing file
# - Reference usages [text][ref]       — ref has a matching definition in this file
# - Movable artifacts — a `<prefix>-<name>.md` file with a lowercase prefix
#   (`meta-`, `draft-`, `notes-`, another companion, or `cohort-`) under
#   `.arc/active/` or `.arc/backlog/` carries no relative link at all, since it
#   relocates between lifecycle directories
#
# Skips:
# - External links (http, https, mailto, ftp, ssh, git)
# - Anchor-only links (#section)
# - Links inside inline code spans (`...`)
# - Links inside fenced code blocks (```...```)
#
# Resolution rules:
# - Relative paths resolve from the source file's directory, not cwd
# - Anchor fragments (file.md#anchor) are stripped before the file-existence check
# - Absolute paths (starting with /) resolve from the repository root
# - Movable artifact targets and ignored ARC targets are refused
#
# Non-markdown files passed as args are skipped silently.
# Missing worktree sources are skipped silently; staged sources need no worktree file.
#
# Exit codes: 0 = all links resolve, 1 = link violation or staged source read failure.

set -eu

errors=0

# Emit a diagnostic to stderr and track failure.
diagnostic() {
    echo "$1" >&2
    errors=$((errors + 1))
}

# Determine if a target is an external link (scheme-prefixed URL).
is_external() {
    case "$1" in
        http://*|https://*|mailto:*|ftp://*|ftps://*|ssh://*|git://*) return 0 ;;
        *) return 1 ;;
    esac
}

# normalize an absolute path lexically into `normalized`, including a path that does not exist
normalize_path() {
    local rest="$1/" part
    normalized=""
    while [ -n "$rest" ]; do
        part="${rest%%/*}"
        rest="${rest#*/}"
        case "$part" in
            ''|.) ;;
            ..) normalized="${normalized%/*}" ;;
            *) normalized+="/$part" ;;
        esac
    done
    [ -n "$normalized" ] || normalized=/
}

# decode percent bytes once into `decoded`; keep malformed escapes for the existence check to report
decode_path() {
    local rest="$1" byte
    decoded=""
    while [[ "$rest" =~ ^([^%]*)%([[:xdigit:]]{2})(.*)$ ]]; do
        decoded+="${BASH_REMATCH[1]}"
        printf -v byte '%b' "\x${BASH_REMATCH[2]}"
        decoded+="$byte"
        rest="${BASH_REMATCH[3]}"
    done
    decoded+="$rest"
}

# Recognize movable targets across every lifecycle directory.
is_movable_target() {
    case "$1" in
        .arc/active/*|.arc/backlog/*|.arc/completed/*) ;;
        *) return 1 ;;
    esac
    [[ "${1##*/}" =~ ^[a-z]+-.+\.md$ ]]
}

# print each source's links as records in source order: its reference definitions' targets, then its inline targets, as
# `T <source> <target>`, then each usage of an undefined reference as `R <source> <reference>`
# fenced blocks are dropped and code spans masked first, so link-like text inside backticks is not a link
extract_links() { # reads each source's text after a line `<marker> <source>`
    LC_ALL=C awk -v marker="$marker " '
        # the text after the last opening bracket that has any, without the closing one
        function last_group(text, open,    end) {
            end = length(text) - 1
            for (start = end - 1; start > 0 && substr(text, start, 1) != open; start--);
            return substr(text, start + 1, end - start)
        }
        function finish(    i) {
            printf "%s%s", definitions, inline
            for (i = 1; i <= usages; i++) {
                if (tolower(usage[i]) in defined) continue
                # only the ASCII letters are folded here, so the caller compares again when either side has others
                if ((usage[i] labels) ~ /[^\001-\177]/) printf "%s", labels
                print "R " source " " usage[i]
            }
            definitions = inline = labels = ""; usages = fenced = 0; split("", defined)
        }
        index($0, marker) == 1 { finish(); source = substr($0, length(marker) + 1); next }
        /^```/ { fenced = !fenced; next }
        fenced { next }
        {
            while (match($0, /`[^`]*`/)) $0 = substr($0, 1, RSTART - 1) "CODESPAN" substr($0, RSTART + RLENGTH)
            if (match($0, /^\[[^]]+\]:/)) {
                label = substr($0, 2, RLENGTH - 3); target = substr($0, RLENGTH + 1)
                sub(/^[ \t\r\f\v]+/, "", target)
                if (target != "") {
                    defined[tolower(label)]; labels = labels "L " source " " label "\n"
                    sub(/ .*/, "", target); definitions = definitions "T " source " " target "\n"
                }
            }
            for (rest = $0; match(rest, /\[[^]]*\]\([^)]+\)/); rest = substr(rest, RSTART + RLENGTH)) {
                target = last_group(substr(rest, RSTART, RLENGTH), "(")
                sub(/ .*/, "", target); inline = inline "T " source " " target "\n"
            }
            if ($0 ~ /^\[[^]]*\]:/) next
            for (rest = $0; match(rest, /\[[^]]*\]\[[^]]+\]/); rest = substr(rest, RSTART + RLENGTH))
                usage[++usages] = last_group(substr(rest, RSTART, RLENGTH), "[")
        }
        END { finish() }
    '
}

# Determine if a file is a movable artifact: a work item's or cohort's record
# inside a lifecycle directory, which moves by rename with no content edit.
is_movable() {
    case "/$1" in
        */.arc/active/*|*/.arc/backlog/*) ;;
        *) return 1 ;;
    esac
    [[ "${1##*/}" =~ ^[a-z]+-.+\.md$ ]]
}

# resolve one link target: report a violation that needs no lookup, or leave the path in `resolved` for the caller
# Args: source_file source_dir target movable
resolve_target() {
    local source_file="$1" source_dir="$2" target="$3" movable="$4" file_part
    resolved=""

    [ -z "$target" ] && return 0
    is_external "$target" && return 0

    # without its query and fragment, an anchor-only link leaves no file to check
    file_part="${target%%#*}"
    file_part="${file_part%%\?*}"
    decode_path "$file_part"
    file_part="$decoded"
    [ -z "$file_part" ] && return 0

    # A relative link from a movable artifact breaks on its next relocation.
    if [ "$movable" = 1 ]; then
        case "$file_part" in
            /*) ;;
            *)
                violation="$source_file: relative link in movable artifact -> $target"
                return 0
                ;;
        esac
    fi

    case "$file_part" in
        /*) normalize_path "${repo_root}/${file_part#/}" ;;
        *)  normalize_path "${source_dir}/${file_part}" ;;
    esac
    case "$normalized" in
        "$repo_root"/.arc/*)
            if is_movable_target "${normalized#"$repo_root"/}"; then
                violation="$source_file: link to movable artifact -> $target"
                return 0
            fi
            ;;
    esac
    resolved="$normalized"
}

# determine if a resolved path exists
target_exists() {
    [ -e "$1" ] && return 0
    # Package source convention: rendered output paths (`<file>.md`) may be
    # backed by `<file>.template.md` in `packages/arc-framework/arc/`. Try the
    # templated form before reporting a broken link. See
    # `src/lib/classification.ts` `toOutputPath()` for the rename canonical.
    case "$1" in
        *.md) [ -e "${1%.md}.template.md" ] ;;
        *) return 1 ;;
    esac
}

# leave an operand's folder in `folder` and its file name in `name`
# whether a backslash separates folders depends on the system, which `dirname` and `basename` know
split_operand() {
    case "$1" in
        *\\*) folder=$(dirname -- "$1"); name=$(basename -- "$1") ;;
        */*) folder="${1%/*}"; name="${1##*/}" ;;
        *) folder=.; name="$1" ;;
    esac
    [ -n "$folder" ] || folder=/
}

# determine if an operand is a source whose links are checked
is_checked_source() {
    # an empty file has no links, and `awk` would not report opening it
    if [ "$staged" = 0 ] && { [ ! -f "$1" ] || [ ! -s "$1" ]; }; then return 1; fi
    case "$1" in *.md) ;; *) return 1 ;; esac

    # Skip template source files. Their links use post-install-relative
    # paths (e.g., `AGENT-BRIEF.ARC.md` from a template, or
    # `[ARCHIVE_PATH]` placeholders) that resolve at install destination,
    # not at storage location. Install-integration tests validate the
    # rendered output.
    split_operand "$1"
    case "$name" in
        *.template.md|template-*.md) return 1 ;;
    esac

    # Skip archived content. Archives document prior state at archival
    # time; rewriting links violates "document what is, not what was"
    # (DEV-RULES.ARC § Documentation Boundaries).
    case "$1" in
        */completed/*|completed/*) return 1 ;;
    esac
}

# find each staged source's blob in one Git call; an unreadable one keeps an empty entry in `blobs`
find_staged_blobs() {
    local file object found IFS=$'\n'
    found=$(
        for file in "${sources[@]}"; do
            case "$file" in
                # one line names one object, so a name holding a line break is looked up on its own
                (*$'\n'*) git rev-parse --verify --quiet ":$file" || echo - ;;
                (*) printf ':%s\n' "$file" ;;
            esac
        done | git cat-file --batch-check='%(objecttype) %(objectname)'
    )
    blobs=()
    set -f
    for object in $found; do
        case "$object" in
            "blob "*) blobs+=("${object#blob }") ;;
            *) blobs+=("") ;;
        esac
    done
    set +f
}

# print each source's text after a line `<marker> <source>`
read_sources() {
    local i file
    local operands=()
    if [ "$staged" = 1 ]; then
        for ((i = 0; i < ${#sources[@]}; i++)); do
            [ -z "${blobs[i]:-}" ] || printf '%s %s\n' "${blobs[i]}" "$i"
        done | git cat-file --batch="$marker %(rest)"
    else
        for file in "${sources[@]}"; do
            # `awk` would read a bare `a=b.md` as setting a variable
            if [[ "$file" =~ ^[A-Za-z_][A-Za-z_0-9]*= ]]; then file="./$file"; fi
            operands+=("$file")
        done
        LC_ALL=C awk -v marker="$marker" 'FNR == 1 { print marker " " source++ } { print }' "${operands[@]}"
    fi
}

# list in `ignored` which of the `arc_paths` Git ignores, in one call; fails when Git cannot say
find_ignored() {
    local path last
    ignored=()
    while IFS= read -r -d '' path; do
        ignored+=("$path")
    done < <(
        status=0
        printf '%s\0' "${arc_paths[@]}" | git -C "$repo_root" check-ignore -z --stdin 2>/dev/null || status=$?
        printf '%s\0' "$status"
    )
    last=$((${#ignored[@]} - 1))
    path="${ignored[last]}"
    unset "ignored[last]"
    [ "$path" -le 1 ]
}

# print 0 when Git ignores the path and 1 when it does not; any other number means Git could not say
ignored_status() {
    local path status=0
    if [ "$ignore_known" = 1 ]; then
        for path in ${ignored[@]+"${ignored[@]}"}; do
            [ "$path" != "$1" ] || { echo 0; return; }
        done
        echo 1
    else
        git -C "$repo_root" check-ignore -q -- "$1" || status=$?
        echo "$status"
    fi
}

# Main
staged=0
if [ "${1:-}" = --staged ]; then staged=1; shift; fi
if [ $# -eq 0 ]; then
    exit 0
fi

has_repository=1
repo_root=$(git rev-parse --show-toplevel 2>/dev/null) || { repo_root=$(pwd -P); has_repository=0; }
normalize_path "$(cd "$repo_root" && pwd -P)"
repo_root="$normalized"

sources=()
for file in "$@"; do
    if is_checked_source "$file"; then sources+=("$file"); fi
done
[ "${#sources[@]}" -gt 0 ] || exit 0

# text no source holds, so a line starting with it is a boundary
marker="arc-source-$$-$RANDOM$RANDOM$RANDOM"
[ "$staged" = 0 ] || find_staged_blobs
if ! records=$(set -o pipefail; read_sources | extract_links); then
    for ((i = 0; i < ${#sources[@]}; i++)); do
        if [ "$staged" = 1 ] && ! git cat-file blob "${blobs[i]:-}" >/dev/null 2>&1; then
            diagnostic "${sources[i]}: could not read staged Markdown; restage the file and retry"
        fi
    done
    [ "$errors" -gt 0 ] || diagnostic "could not read the Markdown sources; retry the check"
    exit 1
fi

# settle what needs no lookup, and gather the ARC targets for one ignore query
found_violations=()
found_sources=()
found_targets=()
found_paths=()
arc_paths=()
labels=""
current=-1

add_finding() { # <violation> <target> <path>
    found_sources+=("$current")
    found_violations+=("$1")
    found_targets+=("$2")
    found_paths+=("$3")
}

# move to a source, reporting on the way each one before it that could not be read
enter_source() {
    while [ "$current" -lt "$1" ]; do
        current=$((current + 1))
        [ "$current" -lt "${#sources[@]}" ] || return 0
        if [ "$staged" = 1 ] && [ -z "${blobs[current]:-}" ]; then
            add_finding "${sources[current]}: could not read staged Markdown; restage the file and retry" "" ""
        fi
    done
}

# split in memory: `read` takes a pipe one byte at a time, which is slow on Windows
entered=-1
set -f
IFS=$'\n'
for record in $records; do
    kind="${record%% *}"
    record="${record#* }"
    index="${record%% *}"
    value="${record#* }"
    if [ "$index" != "$entered" ]; then
        enter_source "$index"
        entered="$index"
        labels=""
        source_file="${sources[index]}"
        split_operand "$source_file"
        if [ "$staged" = 1 ]; then
            normalize_path "$repo_root/$folder"
            source_dir="$normalized"
        else
            source_dir=$(cd "$folder" && pwd -P)
        fi
        movable=0
        if is_movable "$source_dir/$name"; then movable=1; fi
    fi
    case "$kind" in
        L) labels+="$value"$'\n' ;;
        R)
            if [ -z "$labels" ] || ! printf '%s' "$labels" | grep -Fqix -- "$value"; then
                add_finding "$source_file: undefined reference -> [$value]" "" ""
            fi
            labels=""
            ;;
        T)
            violation=""
            resolve_target "$source_file" "$source_dir" "$value" "$movable"
            if [ -n "$violation$resolved" ]; then add_finding "$violation" "$value" "$resolved"; fi
            case "$resolved" in
                "$repo_root"/.arc/*) arc_paths+=("${resolved#"$repo_root"/}") ;;
            esac
            ;;
    esac
done
unset IFS
set +f
enter_source "${#sources[@]}"

ignore_known=1
ignored=()
if [ "$has_repository" = 1 ] && [ "${#arc_paths[@]}" -gt 0 ] && ! find_ignored; then ignore_known=0; fi

for ((i = 0; i < ${#found_sources[@]}; i++)); do
    if [ -n "${found_violations[i]}" ]; then
        diagnostic "${found_violations[i]}"
        continue
    fi
    source_file="${sources[found_sources[i]]}"
    path="${found_paths[i]}"
    case "$has_repository$path" in
        "1$repo_root"/.arc/*)
            if [ "$ignore_known" = 0 ] || [ "${#ignored[@]}" -gt 0 ]; then
                case "$(ignored_status "${path#"$repo_root"/}")" in
                    0)
                        diagnostic "$source_file: link to ignored ARC path -> ${found_targets[i]}"
                        continue
                        ;;
                    1) ;;
                    *)
                        diagnostic "$source_file: cannot inspect ARC target ignore rules -> ${found_targets[i]}"
                        continue
                        ;;
                esac
            fi
            ;;
    esac
    target_exists "$path" || diagnostic "$source_file: broken link -> ${found_targets[i]}"
done

if [ "$errors" -gt 0 ]; then
    exit 1
fi
exit 0
