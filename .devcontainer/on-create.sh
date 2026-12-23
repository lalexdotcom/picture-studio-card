#!/usr/bin/env bash
# onCreateCommand: agent tooling. Project setup goes in post-create.sh.
set -euo pipefail

# A new volume is root-owned. Not -R: it would descend into the host's
# projects bind mount and rewrite its owner on a Linux host.
sudo chown node:node /ai-tools/.claude

# remoteEnv does not reach lifecycle scripts (see devcontainer.json).
export PATH="$HOME/.local/bin:$PATH"

uv tool install -p 3.13 "serena-agent==2.1.0"
# tokenizers 1.0 dropped Tokenizer.enable_truncation, which chromadb 1.5.9 still
# calls: mining dies on an AttributeError (chroma-core/chroma#8097).
uv tool install mempalace --with "tokenizers<1"

# The hooks call serena-hooks by name through remoteEnv's PATH: if uv installs
# elsewhere, they silently no-op. Checked by path, since `command -v` sees the
# export above.
[ -x "$HOME/.local/bin/serena-hooks" ] || {
	echo "serena-hooks is not in ~/.local/bin; check the PATH entry in devcontainer.json" >&2
	exit 1
}

claude plugin marketplace add anthropics/claude-plugins-official
claude plugin install superpowers@claude-plugins-official --scope user

claude plugin marketplace add MemPalace/mempalace
claude plugin install mempalace@mempalace --scope user

# Serena honours project.yml's ls_specific_settings, which point typescript_tsgo
# at the project's own TypeScript, only for a trusted project.
config="$SERENA_HOME/serena_config.yml"
[ -f "$config" ] || serena init >/dev/null
"$(uv tool dir)/serena-agent/bin/python" - "$config" "$PWD" <<'EOF'
import sys
from ruamel.yaml import YAML
path, root = sys.argv[1:]
yaml = YAML()
with open(path) as f:
    config = yaml.load(f)
patterns = config.get("trusted_project_path_patterns") or []
if root not in patterns:
    patterns.append(root)
    config["trusted_project_path_patterns"] = patterns
    with open(path, "w") as f:
        yaml.dump(config, f)
EOF

# The shared server post-start.sh starts at every container start.
claude mcp remove serena --scope user 2>/dev/null || true
claude mcp add --transport http serena http://127.0.0.1:9121/mcp --scope user

# chromadb caches its 79 MB ONNX model in ~/.cache/chroma, hardcoded and off the
# persisted /ai-tools. The home is fresh at on-create: nothing to migrate.
mkdir -p /ai-tools/.cache/chroma "$HOME/.cache"
ln -sfn /ai-tools/.cache/chroma "$HOME/.cache/chroma"

# skills installs into .claude/skills and skills-lock.json under the current
# directory, not the git root: pinned to the repo root, whoever invokes this.
# Not changelog-maintenance, which the template also installs: it answers to
# "on sort la 1.6" with an [Unreleased] workflow, where this repository has
# ship-version, its own scripts and a release workflow that reads its headings.
# Non-fatal: the skill is committed, and a failure here would skip post-create.
(cd "$(dirname "$0")/.." &&
	npx -y skills add lalexdotcom/skills -s handoff -a claude-code -y) ||
	echo "handoff skill not refreshed; the committed copy stays" >&2
