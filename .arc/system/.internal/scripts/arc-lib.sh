#!/usr/bin/env bash
# Shared shell library for ARC scripts and hooks.
# Location: .arc/system/.internal/scripts/arc-lib.sh
#
# Source this file — do not execute directly.
# All callers must run from the repository root.
#
# Usage from hooks:   . "$(dirname "$0")/../scripts/arc-lib.sh"
# Usage from scripts: . "$(dirname "$0")/arc-lib.sh"

# Guard against direct execution
if [ "$(basename "$0")" = "arc-lib.sh" ]; then
    echo "Error: arc-lib.sh is a library — source it, don't execute it." >&2
    echo "  Usage: . path/to/arc-lib.sh" >&2
    exit 1
fi

# ============================================================================
# Colors — conditional on TTY and NO_COLOR convention (https://no-color.org/)
# ============================================================================

# shellcheck disable=SC2034
if [ -t 1 ] && [ -z "${NO_COLOR:-}" ] && [ "${TERM:-}" != "dumb" ]; then
    ARC_RED='\033[0;31m'
    ARC_YELLOW='\033[1;33m'
    ARC_GREEN='\033[0;32m'
    ARC_NC='\033[0m'
else
    ARC_RED=''
    ARC_YELLOW=''
    ARC_GREEN=''
    ARC_NC=''
fi

# ============================================================================
# Configuration
# ============================================================================

# default config file path, relative to the repository root
ARC_CONFIG_FILE="${ARC_CONFIG_FILE:-.arc/system/arc-config.yml}"

# the config file's setting lines, and the path they were read from
_arc_config_lines=()
_arc_config_source=""

# _arc_config_load
#
# keep the lines of the config file that can hold a setting, so that reading one starts no program: starting programs is
# slow on Windows. with no readable file there are no lines, and the next read looks again.
_arc_config_load() {
    local line
    _arc_config_lines=()
    _arc_config_source=""
    if [ ! -f "$ARC_CONFIG_FILE" ] || [ ! -r "$ARC_CONFIG_FILE" ]; then
        return 0
    fi

    while IFS= read -r line || [ -n "$line" ]; do
        case "$line" in
            '' | '#'*) ;;
            *) _arc_config_lines+=("$line") ;;
        esac
    done < "$ARC_CONFIG_FILE"
    _arc_config_source="$ARC_CONFIG_FILE"
}

# loaded here because callers read settings in subshells, which cannot keep what they load
_arc_config_load

# arc_config_get <key> <default>
#
# read a value from arc-config.yml using line-based shell matching; the first line for a key wins.
# falls back to <default> if the config file is missing or the key is not found.
# empty values in the config file are treated as absent (returns default).
arc_config_get() {
    local key="$1"
    local default="$2"
    local pattern="^${key}:"
    local line
    local value=""

    if [ "$_arc_config_source" != "$ARC_CONFIG_FILE" ]; then
        _arc_config_load
    fi

    # an empty array counts as unset in bash before 4.4, which `set -u` refuses
    for line in ${_arc_config_lines[@]+"${_arc_config_lines[@]}"}; do
        if [[ $line =~ $pattern ]]; then
            value="${line#*:}"
            break
        fi
    done
    value="${value#"${value%%[![:space:]]*}"}"
    value="${value%"${value##*[![:space:]]}"}"

    if [ -z "$value" ]; then
        echo "$default"
        return
    fi

    # strip surrounding quotes (YAML values may be quoted to avoid parser ambiguity)
    case "$value" in \"*\") value="${value#?}"; value="${value%?}" ;; esac
    case "$value" in \'*\') value="${value#?}"; value="${value%?}" ;; esac
    echo "$value"
}

# arc_config_keys
#
# List all uncommented key names present in the config file.
# Output: one key per line (e.g., "branch.base", "commit.format").
arc_config_keys() {
    if [ ! -f "$ARC_CONFIG_FILE" ]; then
        return
    fi

    grep -E '^[a-z][a-z0-9_.]+:' "$ARC_CONFIG_FILE" 2>/dev/null | cut -d: -f1
}
