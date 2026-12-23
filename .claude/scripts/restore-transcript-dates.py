#!/usr/bin/env python3
"""Give every Claude transcript back its real date. Written to run as a SessionStart hook.

A Claude Code update, which every container rebuild brings, rewrites transcript files in
bulk (observed once: dozens of files pushed up to ten days into the future, clustered on a
handful of exact instants). The file's mtime then says when the migration ran, not when the
conversation happened — which breaks sorting, `find -mtime`, and any judgement about a
session's age.

The real date is inside the file: every message record carries an ISO `timestamp`, and the
newest one is the conversation's last activity. This hook re-derives it and resets the
mtime, leaving the atime alone. Only the last 64 KiB of each transcript is scanned, so a
full pass costs a few MB at most: no cache.

Every correction and every error goes to restore-transcript-dates.log in the Claude config
directory; the hook's stdout is not free for it, since Claude Code reads the systemMessage
there. Never fails a session: every error path exits 0.
"""

import datetime
import json
import os
import re
import sys
import time
import traceback

TAIL_BYTES = 64 * 1024
TOLERANCE_SECONDS = 3600  # a bulk rewrite drifts by days; an hour of slack costs nothing
LIVE_GRACE_SECONDS = 60  # a file written this recently is probably still being appended to
TIMESTAMP = re.compile(rb'"timestamp":"(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z)"')


def iso(epoch):
    return datetime.datetime.fromtimestamp(epoch, datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def log(config_dir, lines):
    try:
        with open(os.path.join(config_dir, "restore-transcript-dates.log"), "a") as handle:
            for line in lines:
                handle.write(f"{iso(time.time())} {line}\n")
    except OSError:
        pass


def last_timestamp(path, size):
    """The newest ISO timestamp in the file, as epoch seconds, or None."""
    with open(path, "rb") as handle:
        if size > TAIL_BYTES:
            handle.seek(-TAIL_BYTES, os.SEEK_END)
        found = TIMESTAMP.findall(handle.read())
        if not found and size > TAIL_BYTES:
            # A transcript whose tail carries no timestamped record — read it whole.
            handle.seek(0)
            found = TIMESTAMP.findall(handle.read())
    if not found:
        return None
    # Parsed as explicit UTC, never through local time: time.mktime would read the stamp in
    # whatever TZ the container happens to carry, and its DST offset too.
    naive = datetime.datetime.strptime(max(found).decode()[:19], "%Y-%m-%dT%H:%M:%S")
    return naive.replace(tzinfo=datetime.timezone.utc).timestamp()


def main(config_dir):
    projects = os.path.join(config_dir, "projects")
    if not os.path.isdir(projects):
        log(config_dir, [f"no transcripts directory at {projects}"])
        return

    try:
        payload = json.load(sys.stdin)
    except Exception:
        payload = {}
    live_session = payload.get("session_id") or ""

    now = time.time()
    lines = []
    fixed = failed = 0

    for root, _dirs, files in os.walk(projects):
        for name in files:
            if not name.endswith(".jsonl"):
                continue
            if live_session and name.startswith(live_session):
                continue
            path = os.path.join(root, name)
            try:
                info = os.stat(path)
                age = now - info.st_mtime
                # Only a file touched in the recent PAST may still be being appended to. The
                # bug this hook exists for pushes mtimes into the FUTURE, where `age` goes
                # negative — an unguarded `age < GRACE` skipped exactly those files.
                if 0 <= age < LIVE_GRACE_SECONDS:
                    continue
                real = last_timestamp(path, info.st_size)
                if real is None or abs(real - info.st_mtime) <= TOLERANCE_SECONDS:
                    continue
                os.utime(path, (info.st_atime, real))
            except FileNotFoundError:
                continue  # deleted since the walk listed it
            except Exception as error:
                failed += 1
                lines.append(f"failed {path}: {error!r}")
                continue
            fixed += 1
            lines.append(f"fixed  {path}: {iso(info.st_mtime)} -> {iso(real)}")

    log(config_dir, lines)
    messages = []
    if fixed:
        messages.append(f"Restored the real date of {fixed} transcript file(s).")
    if failed:
        messages.append(f"Could not check {failed} transcript file(s): see restore-transcript-dates.log.")
    if messages:
        print(json.dumps({"systemMessage": " ".join(messages)}))


if __name__ == "__main__":
    # No fallback to ~/.claude: the container sets CLAUDE_CONFIG_DIR, and on a host, where
    # the scaffold's own settings.json runs this hook too, the host's transcripts are not
    # ours to rewrite.
    config = os.environ.get("CLAUDE_CONFIG_DIR")
    if config:
        try:
            main(config)
        except Exception:
            # A hook must never be why a session fails to start.
            log(config, ["crashed:", *traceback.format_exc().splitlines()])
            print(json.dumps({"systemMessage": "restore-transcript-dates crashed: see its log."}))
