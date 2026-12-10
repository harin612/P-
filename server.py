#!/usr/bin/env python3
"""Static site plus one recommendation route. User photos are not saved."""

import json
import ssl
import urllib.error
import urllib.request
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
MODELS = ("gemini-3.5-flash-lite", "gemini-2.5-flash", "gemini-2.0-flash")
MAX_BODY = 12 * 1024 * 1024
CA_FILE = "/etc/ssl/cert.pem"
SSL_CONTEXT = ssl.create_default_context(cafile=CA_FILE) if Path(CA_FILE).exists() else ssl.create_default_context()


def load_env():
    env = {}
    path = ROOT / ".env"
    if not path.exists():
        return env
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        env[key.strip()] = value.strip().strip('"').strip("'")
    return env


def load_catalog():
    books = []
    for name in ("catalog-books.js", "bestseller-books.js"):
        text = (ROOT / "js" / name).read_text(encoding="utf-8")
        data, _ = json.JSONDecoder().raw_decode(text[text.index("[") :])
        for book in data:
            summary = " ".join(str(book.get("summary") or "").split())
            books.append({
                "id": book.get("id"),
                "title": book.get("title") or "",
                "author": book.get("author") or "",
                "genre": book.get("genre") or "",
                "emotions": book.get("emotions") or [],
                "summary": summary[:80],
            })
    return books


CATALOG = load_catalog()
CATALOG_BY_ID = {book["id"]: book for book in CATALOG}
ENV = load_env()


class QuotaExceeded(RuntimeError):
    pass


def ask_gemini(text, image, purpose="recommend"):
    key = ENV.get("GEMINI_API_KEY") or ""
    if not key:
        raise RuntimeError("GEMINI_API_KEY가 없습니다.")
    has_image = bool(image and image.get("data"))
    if purpose == "keywords":
        prompt = (
            "사진의 분위기를 한국어 키워드 3개에서 5개로 적으세요. "
            "예: 비 오는 밤, 고요, 그리움. "
            "책을 고르지 마세요. picks는 빈 배열입니다. JSON만 답하세요. "
            '형식: {"keywords":["",""],"picks":[]}\n\n'
            "사용자 글:\n" + (text or "(없음)")
        )
    else:
        prompt = (
            "당신은 문학 서재 사서입니다. "
            + (
                "사진이 있으면 그 사진의 분위기를 한국어 키워드 3개에서 5개로 적으세요. "
                "예: 비 오는 밤, 고요, 그리움. "
                "사용자가 적어 둔 글이 있으면 그 글과 키워드와 사진을 함께 보고 책을 고르세요. "
                if has_image
                else "글만 보고 책을 고르세요. keywords는 빈 배열입니다. "
            )
            + "아래 서재에서 그 기분과 상황에 맞는 책을 최대 3권 고르세요. "
            "목록에 있는 id만 쓰세요. 맞는 책이 없으면 picks는 빈 배열입니다. "
            "reason은 한국어 한 문장입니다. JSON만 답하세요. "
            '형식: {"keywords":["",""],"picks":[{"id":"","reason":""}]}\n\n'
            "사용자 글:\n" + (text or "(없음)") + "\n\n서재:\n" + json.dumps(CATALOG, ensure_ascii=False)
        )
    parts = [{"text": prompt}]
    if image and image.get("data"):
        parts.append({
            "inline_data": {
                "mime_type": image.get("mime") or "image/jpeg",
                "data": image["data"],
            }
        })
    payload = {
        "contents": [{"parts": parts}],
        "generationConfig": {"temperature": 0.4, "responseMimeType": "application/json"},
    }
    raw_body = json.dumps(payload).encode("utf-8")
    last_error = None
    for model in MODELS:
        url = "https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent"
        request = urllib.request.Request(
            url,
            data=raw_body,
            headers={"Content-Type": "application/json", "x-goog-api-key": key},
            method="POST",
        )
        try:
            with urllib.request.urlopen(request, timeout=60, context=SSL_CONTEXT) as response:
                raw = response.read().decode("utf-8")
            return parse_answer(raw)
        except urllib.error.HTTPError as error:
            detail = error.read().decode("utf-8", errors="replace")[:300]
            if error.code == 429:
                raise QuotaExceeded("사용 한도를 넘겼습니다.")
            last_error = RuntimeError("제미나이 응답 " + str(error.code) + " " + detail)
            if error.code not in (404, 400):
                break
        except urllib.error.URLError as error:
            raise RuntimeError("제미나이에 연결하지 못했습니다.") from error
    raise last_error or RuntimeError("제미나이 추천을 열지 못했습니다.")


def parse_answer(raw):
    body = json.loads(raw)
    parts = (((body.get("candidates") or [{}])[0].get("content") or {}).get("parts") or [])
    text = "\n".join(part.get("text") or "" for part in parts).strip()
    if text.startswith("```"):
        text = text.strip("`")
        if text.startswith("json"):
            text = text[4:].strip()
    parsed = json.loads(text)
    picks = []
    seen = set()
    for item in parsed.get("picks") or []:
        book_id = str(item.get("id") or "")
        if book_id not in CATALOG_BY_ID or book_id in seen:
            continue
        seen.add(book_id)
        reason = " ".join(str(item.get("reason") or "").split())
        picks.append({"id": book_id, "reason": reason or "글과 사진을 함께 보고 고른 책입니다."})
        if len(picks) == 3:
            break
    keywords = []
    for word in parsed.get("keywords") or []:
        cleaned = " ".join(str(word).split())
        if cleaned and cleaned not in keywords:
            keywords.append(cleaned[:24])
        if len(keywords) == 5:
            break
    return {"keywords": keywords, "picks": picks}


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def do_POST(self):
        if self.path.split("?", 1)[0] != "/api/recommend":
            self.send_error(404)
            return
        length = int(self.headers.get("Content-Length") or 0)
        if length > MAX_BODY:
            self.respond(413, {"ok": False, "error": "사진이 너무 큽니다."})
            return
        try:
            incoming = json.loads(self.rfile.read(length).decode("utf-8") or "{}")
            text = str(incoming.get("text") or "")[:240]
            image = incoming.get("image") if isinstance(incoming.get("image"), dict) else None
            if image and len(str(image.get("data") or "")) > 10_000_000:
                self.respond(413, {"ok": False, "error": "사진이 너무 큽니다."})
                return
            purpose = "keywords" if incoming.get("purpose") == "keywords" else "recommend"
            result = ask_gemini(text, image, purpose)
            self.respond(200, {"ok": True, "picks": result["picks"], "keywords": result["keywords"]})
        except QuotaExceeded:
            self.respond(200, {"ok": False, "quota": True})
        except Exception as error:
            self.respond(200, {"ok": False, "error": str(error)[:180]})

    def respond(self, status, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


if __name__ == "__main__":
    server = ThreadingHTTPServer(("127.0.0.1", 8765), Handler)
    print("책갈피 http://127.0.0.1:8765/  서재", len(CATALOG), "권")
    server.serve_forever()
