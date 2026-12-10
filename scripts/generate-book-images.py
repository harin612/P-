#!/usr/bin/env python3
"""Create one scene image per book title and point every summary JSON at it."""

import json
import os
import subprocess
import tempfile
import threading
import urllib.parse
from concurrent.futures import ThreadPoolExecutor, as_completed

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "도서자료 요약")
OUT = os.path.join(ROOT, "image")
WORKERS = 8

print_lock = threading.Lock()


def safe_filename(title):
    name = title.replace("/", "／").replace("\x00", "").strip()
    raw = name.encode("utf-8")
    limit = 240
    if len(raw) > limit:
        cut = raw[:limit]
        while cut:
            try:
                name = cut.decode("utf-8")
                break
            except UnicodeDecodeError:
                cut = cut[:-1]
    return name + ".jpg"


def hide_logo(path):
    image = Image.open(path).convert("RGB")
    width, height = image.size
    top = max(0, height - 36)
    left = max(0, width - 180)
    if top > 40:
        patch = image.crop((left, top - 40, width, top)).resize((width - left, height - top))
        image.paste(patch, (left, top))
    image.save(path, "JPEG", quality=88)


def download(title, summary, dest):
    if os.path.exists(dest) and os.path.getsize(dest) > 8000:
        return "skip"
    prompt = (
        "Photorealistic cinematic photograph, no text, no letters, no logo, no watermark. "
        "Book title: " + title + ". "
        "Scene from this summary: " + summary[:240]
    )
    seed = abs(hash(title)) % 1000000
    url = (
        "https://image.pollinations.ai/prompt/"
        + urllib.parse.quote(prompt, safe="")
        + f"?width=1280&height=720&nologo=true&seed={seed}"
    )
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    last_error = "unknown"
    for _ in range(3):
        fd, tmp = tempfile.mkstemp(suffix=".jpg")
        os.close(fd)
        try:
            result = subprocess.run(
                ["curl", "-fsSL", "-A", "Mozilla/5.0", "--max-time", "120", "--globoff", "-o", tmp, url],
                capture_output=True,
                text=True,
            )
            if result.returncode != 0 or os.path.getsize(tmp) < 8000:
                last_error = (result.stderr or "small file").strip()[:180]
                continue
            with open(tmp, "rb") as handle:
                if handle.read(2) != b"\xff\xd8":
                    last_error = "not jpeg"
                    continue
            os.replace(tmp, dest)
            tmp = ""
            hide_logo(dest)
            return "ok"
        except Exception as exc:
            last_error = str(exc)[:180]
        finally:
            if tmp and os.path.exists(tmp):
                os.remove(tmp)
    raise RuntimeError(last_error)


def collect():
    books = {}
    for dirpath, _, filenames in os.walk(DATA):
        for name in filenames:
            if not name.endswith(".json"):
                continue
            path = os.path.join(dirpath, name)
            with open(path, encoding="utf-8") as handle:
                data = json.load(handle)
            title = ((data.get("metadata") or {}).get("doc_name") or "").strip()
            summary = (data.get("summary") or "").strip()
            if not title:
                continue
            current = books.get(title)
            if current is None or len(summary) > len(current):
                books[title] = summary
    return books


def link_all(paths):
    updated = 0
    for dirpath, _, filenames in os.walk(DATA):
        for name in filenames:
            if not name.endswith(".json"):
                continue
            path = os.path.join(dirpath, name)
            with open(path, encoding="utf-8") as handle:
                data = json.load(handle)
            title = ((data.get("metadata") or {}).get("doc_name") or "").strip()
            rel = paths.get(title)
            if not rel or data.get("image") == rel:
                continue
            data["image"] = rel
            with open(path, "w", encoding="utf-8") as handle:
                json.dump(data, handle, ensure_ascii=False, indent=2)
                handle.write("\n")
            updated += 1
    return updated


def main():
    books = collect()
    taken = {}
    jobs = []
    for title, summary in books.items():
        filename = safe_filename(title)
        if filename in taken:
            stem, ext = os.path.splitext(filename)
            number = 2
            while f"{stem}-{number}{ext}" in taken:
                number += 1
            filename = f"{stem}-{number}{ext}"
        taken[filename] = title
        jobs.append((title, summary or title, os.path.join(OUT, filename), "image/" + filename))

    done = 0
    failed = []
    paths = {}
    total = len(jobs)

    def work(job):
        title, summary, dest, rel = job
        status = download(title, summary, dest)
        return title, rel, status

    with ThreadPoolExecutor(max_workers=WORKERS) as pool:
        futures = [pool.submit(work, job) for job in jobs]
        for future in as_completed(futures):
            try:
                title, rel, status = future.result()
                paths[title] = rel
                done += 1
                if done % 25 == 0 or done == total:
                    with print_lock:
                        print(f"PROGRESS {done}/{total} failed {len(failed)} last {status}", flush=True)
            except Exception as exc:
                failed.append(str(exc))
                with print_lock:
                    print(f"FAIL {exc}", flush=True)

    linked = link_all(paths)
    print(f"DONE images {len(paths)} failed {len(failed)} json {linked}", flush=True)
    if failed:
        fail_path = os.path.join(ROOT, "scripts", "image-failures.txt")
        with open(fail_path, "w", encoding="utf-8") as handle:
            handle.write("\n".join(failed))


if __name__ == "__main__":
    main()
