"""Build the VPS deployment zip of the reel factory.

Usage (from the project root):  python deploy/make_zip.py [out.zip]
Default output: ../reel-factory-deploy-<date>.zip (outside the project, so it never zips itself).

What goes in (see deploy/DEPLOY.md):
  - every file git tracks (code, settings, templates, styles, dashboard, docs, audio/ music + SFX library, src/),
    taken from the working tree, so the zip is exactly what runs on this PC now
  - the motion-as-code engine (the submodule's tracked files; its node_modules are rebuilt on the VPS)
  - files the factory needs that git leaves out on purpose: the owner's voiceover recordings, the face / person
    models, the house reference reel the style check compares with, the rendered end cards
  - deploy/ (setup script, systemd unit, nginx site, Python requirements)
What stays out: reels, renders, runs, queue, the activity database, raw footage, demos,
node_modules, Python venvs, the Whisper / RIFE models (unused), logins and API keys.
"""
import datetime
import fnmatch
import os
import subprocess
import sys
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PREFIX = "reel-factory/"

EXTRA = [  # needed, but not in git
    "factory/voiceovers/*/audio/*",
    "factory/voiceovers/*/clean/audio/*",
    "tools/effects/models/*.tflite",
    "factory/house/refs/Dgrp_PhmUTo.mp4",
    "factory/house/endcards/*.mp4",
]
SKIP = [  # never, even when tracked
    ".env.local", ".env", "*.env.local", ".dashboard-auth.json", "*.db", "*.db-*",
    "factory/reels/*", "factory/runs/*", "factory/queue/*", "factory/data/*",
    "factory/endcard-demos/*", "factory/.flow-chrome/*",
    "*/node_modules/*", "node_modules/*", "*/__pycache__/*", "*.pyc", "*.part.mp4",
    "factory/house/house-edit-test.mp4",
]


def git_files(cwd):
    out = subprocess.run(["git", "-c", "core.quotepath=off", "ls-files", "-z"], cwd=cwd, capture_output=True, check=True).stdout
    return [f for f in out.decode("utf8").split("\0") if f]


def walk_glob(pattern):
    import glob
    return [os.path.relpath(p, ROOT).replace("\\", "/") for p in glob.glob(os.path.join(ROOT, pattern)) if os.path.isfile(p)]


def main():
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(ROOT), f"reel-factory-deploy-{datetime.date.today()}.zip")
    files = set()
    for f in git_files(ROOT):
        if f == "motion-as-code":
            continue
        files.add(f)
    sub = os.path.join(ROOT, "motion-as-code")
    if os.path.isdir(os.path.join(sub, "app")):
        files.update("motion-as-code/" + f for f in git_files(sub))
    else:
        print("WARNING: motion-as-code is empty here: run from the main checkout (git submodule update --init)")
    for pat in EXTRA:
        found = walk_glob(pat)
        if not found:
            print(f"WARNING: nothing found for {pat}")
        files.update(found)
    for f in walk_glob("deploy/*"):
        files.add(f)
    keep, skipped, missing = [], [], []
    for f in sorted(files):
        if any(fnmatch.fnmatch(f, p) for p in SKIP):
            skipped.append(f)
        elif not os.path.isfile(os.path.join(ROOT, f)):
            missing.append(f)  # tracked but deleted in the working tree
        else:
            keep.append(f)
    size = sum(os.path.getsize(os.path.join(ROOT, f)) for f in keep)
    manifest = [f"Reel factory deployment zip, {datetime.datetime.now():%Y-%m-%d %H:%M}", f"{len(keep)} files, {size / 1e6:.1f} MB before compression", ""] + keep
    store = (".mp4", ".mp3", ".wav", ".png", ".jpg", ".jpeg", ".webp", ".zip", ".tflite", ".woff2", ".ttf", ".otf")
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as z:
        for f in keep:
            z.write(os.path.join(ROOT, f), PREFIX + f, compress_type=zipfile.ZIP_STORED if f.lower().endswith(store) else zipfile.ZIP_DEFLATED)
        z.writestr(PREFIX + "DEPLOY-MANIFEST.txt", "\n".join(manifest) + "\n")
    print(f"{out}\n{len(keep)} files, {size / 1e6:.1f} MB raw, zip {os.path.getsize(out) / 1e6:.1f} MB")
    if skipped:
        print(f"skipped {len(skipped)} tracked file(s): {', '.join(skipped[:10])}")
    if missing:
        print(f"tracked but missing on disk ({len(missing)}): {', '.join(missing[:10])}")


if __name__ == "__main__":
    main()
