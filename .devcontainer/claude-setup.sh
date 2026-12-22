#!/usr/bin/env bash
# Seed the container's Claude Code config from the host's ~/.claude.
#
# The host dir is bind-mounted read-only at /tmp/host-claude. The container's
# own config lives in a named volume (CLAUDE_CONFIG_DIR) so login state,
# history and memory survive rebuilds without writing back to the host.
set -euo pipefail

HOST=/tmp/host-claude
DEST="${CLAUDE_CONFIG_DIR:-$HOME/.claude}"

# Named volumes are created root-owned.
sudo mkdir -p "$DEST"
sudo chown -R "$(id -u):$(id -g)" "$DEST"

if [ ! -d "$HOST" ]; then
  echo "claude-setup: host ~/.claude not mounted, skipping"
  exit 0
fi

# Portable user-level content: host is the source of truth, refreshed on each create.
for item in skills agents commands output-styles CLAUDE.md; do
  if [ -e "$HOST/$item" ]; then
    rm -rf "${DEST:?}/$item"
    cp -R "$HOST/$item" "$DEST/$item"
  fi
done

# settings.json without hooks — host hooks point at macOS-only paths.
if [ -f "$HOST/settings.json" ]; then
  node -e '
    const fs = require("fs");
    const s = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
    delete s.hooks;
    fs.writeFileSync(process.argv[2], JSON.stringify(s, null, 2) + "\n");
  ' "$HOST/settings.json" "$DEST/settings.json"
fi

# Onboarding state and API-key approval live in .claude.json, which on the
# host sits at ~/.claude.json — outside the bind mount. Without them Claude
# Code shows the login/onboarding flow even though settings.json provides
# ANTHROPIC_API_KEY. Mark onboarding done and pre-approve the key (Claude
# identifies approved keys by their last 20 characters).
node -e '
  const fs = require("fs");
  const [cfgPath, settingsPath] = process.argv.slice(1);
  const cfg = fs.existsSync(cfgPath) ? JSON.parse(fs.readFileSync(cfgPath, "utf8")) : {};
  cfg.hasCompletedOnboarding = true;
  let key;
  try { key = JSON.parse(fs.readFileSync(settingsPath, "utf8")).env?.ANTHROPIC_API_KEY; } catch {}
  if (key) {
    const approved = new Set(cfg.customApiKeyResponses?.approved ?? []);
    approved.add(key.slice(-20));
    cfg.customApiKeyResponses = {
      ...cfg.customApiKeyResponses,
      approved: [...approved],
      rejected: cfg.customApiKeyResponses?.rejected ?? [],
    };
  }
  fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2) + "\n");
' "$DEST/.claude.json" "$DEST/settings.json"

# The Claude Code VS Code extension decides "logged in or not" from its own
# process environment / the claudeCode.environmentVariables setting — it never
# reads the env block in settings.json (only the CLI does). Mirror the env
# block into the container's machine-scoped VS Code settings so the sidebar
# doesn't show "Not logged in · Please run /login".
MACHINE_SETTINGS="$HOME/.vscode-server/data/Machine/settings.json"
mkdir -p "$(dirname "$MACHINE_SETTINGS")"
node -e '
  const fs = require("fs");
  const [msPath, settingsPath] = process.argv.slice(1);
  let env;
  try { env = JSON.parse(fs.readFileSync(settingsPath, "utf8")).env; } catch {}
  if (!env || !Object.keys(env).length) process.exit(0);
  let ms = {};
  if (fs.existsSync(msPath)) {
    try { ms = JSON.parse(fs.readFileSync(msPath, "utf8")); }
    catch { console.error("claude-setup: machine settings not plain JSON, skipping env mirror"); process.exit(0); }
  }
  ms["claudeCode.environmentVariables"] =
    Object.entries(env).map(([name, value]) => ({ name, value: String(value) }));
  fs.writeFileSync(msPath, JSON.stringify(ms, null, 2) + "\n");
' "$MACHINE_SETTINGS" "$DEST/settings.json"

# Project memory is keyed by the project path, which differs host vs container.
# Copy once; after that the container's memory is its own.
if [ -n "${HOST_WORKSPACE:-}" ]; then
  host_key=$(printf '%s' "$HOST_WORKSPACE" | sed 's/[^a-zA-Z0-9]/-/g')
  cont_key=$(printf '%s' "$PWD" | sed 's/[^a-zA-Z0-9]/-/g')
  src="$HOST/projects/$host_key/memory"
  dst="$DEST/projects/$cont_key/memory"
  if [ -d "$src" ] && [ ! -d "$dst" ]; then
    mkdir -p "$(dirname "$dst")"
    cp -R "$src" "$dst"
  fi
fi

echo "claude-setup: seeded $DEST from host ~/.claude"
