const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const OUT = path.join(ROOT, "books.json");
const KEYWORDS = [
  "위로", "이별", "우정", "성장", "상실", "불안", "설렘", "고독", "용기", "가족",
  "사랑", "치유", "청춘", "그리움", "희망", "자유", "용서", "일상", "모험", "정체성"
];
const MOODS = [
  "quiet", "intellectual", "hopeful", "wonder", "cozy", "tense",
  "melancholy", "dark", "romantic", "adventure", "social"
];
const PER_KEYWORD = 50;
const BATCH = 8;

function loadEnv(file) {
  if (!fs.existsSync(file)) return;
  fs.readFileSync(file, "utf8").split(/\r?\n/).forEach(function (line) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) return;
    const eq = trimmed.indexOf("=");
    if (eq === -1) return;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = value;
  });
}

function sleep(ms) {
  return new Promise(function (resolve) { setTimeout(resolve, ms); });
}

function isbnOf(item) {
  const raw = String(item.isbn13 || item.isbn || "");
  const match = raw.match(/97[89]\d{10}/);
  return match ? match[0] : "";
}

function parseAladin(body) {
  const text = String(body).trim();
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end === -1) throw new Error("알라딘 응답에서 JSON을 찾지 못했습니다.");
  return JSON.parse(text.slice(start, end + 1));
}

async function searchAladin(keyword, start, key) {
  const url = new URL("http://www.aladin.co.kr/ttb/api/ItemSearch.aspx");
  url.searchParams.set("ttbkey", key);
  url.searchParams.set("Query", keyword);
  url.searchParams.set("QueryType", "Keyword");
  url.searchParams.set("SearchTarget", "Book");
  url.searchParams.set("MaxResults", String(PER_KEYWORD));
  url.searchParams.set("start", String(start));
  url.searchParams.set("output", "js");
  url.searchParams.set("Version", "20131101");
  url.searchParams.set("Cover", "Mid");
  const response = await fetch(url);
  if (!response.ok) throw new Error("알라딘 요청 실패 " + response.status + " (" + keyword + ")");
  const data = parseAladin(await response.text());
  if (data.errorCode) throw new Error("알라딘 오류 " + data.errorCode + " " + (data.errorMessage || ""));
  return Array.isArray(data.item) ? data.item : [];
}

function toBook(item, keyword) {
  return {
    isbn: isbnOf(item),
    title: item.title || "",
    author: item.author || "",
    publisher: item.publisher || "",
    pubDate: item.pubDate || "",
    cover: item.cover || "",
    link: item.link || "",
    description: item.description || "",
    category: item.categoryName || "",
    keywords: [keyword]
  };
}

async function collect(key) {
  const byIsbn = new Map();
  for (const keyword of KEYWORDS) {
    let found = 0;
    let start = 1;
    while (found < PER_KEYWORD && start <= 5) {
      const items = await searchAladin(keyword, start, key);
      if (!items.length) break;
      items.forEach(function (item) {
        const isbn = isbnOf(item);
        if (!isbn || found >= PER_KEYWORD) return;
        found += 1;
        const existing = byIsbn.get(isbn);
        if (existing) {
          if (existing.keywords.indexOf(keyword) === -1) existing.keywords.push(keyword);
          return;
        }
        byIsbn.set(isbn, toBook(item, keyword));
      });
      console.log(keyword + " " + start + "페이지: 이 키워드 " + found + "권, 누적 " + byIsbn.size + "권");
      if (items.length < PER_KEYWORD) break;
      start += 1;
      await sleep(300);
    }
    await sleep(300);
  }
  return Array.from(byIsbn.values());
}

function loadPrevious() {
  if (!fs.existsSync(OUT)) return new Map();
  const list = JSON.parse(fs.readFileSync(OUT, "utf8"));
  const map = new Map();
  (Array.isArray(list) ? list : []).forEach(function (book) {
    if (book && book.isbn) map.set(book.isbn, book);
  });
  return map;
}

function isEnriched(book) {
  return book && Array.isArray(book.moods) && book.moods.length && book.highlight && book.song && book.song.title && Array.isArray(book.situations);
}

function save(books) {
  fs.writeFileSync(OUT, JSON.stringify(books, null, 2));
}

function extractJson(text) {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const raw = fenced ? fenced[1] : text;
  const start = raw.indexOf("[");
  const end = raw.lastIndexOf("]");
  if (start === -1 || end === -1) throw new Error("Claude 응답에서 JSON 배열을 찾지 못했습니다.");
  return JSON.parse(raw.slice(start, end + 1));
}

function cleanMoods(moods) {
  const unique = [];
  (Array.isArray(moods) ? moods : []).forEach(function (mood) {
    if (MOODS.indexOf(mood) !== -1 && unique.indexOf(mood) === -1) unique.push(mood);
  });
  return unique.slice(0, 3);
}

async function enrichBatch(books, apiKey, model) {
  const payload = books.map(function (book) {
    return {
      isbn: book.isbn,
      title: book.title,
      author: book.author,
      keywords: book.keywords,
      description: String(book.description || "").slice(0, 500)
    };
  });
  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01"
    },
    body: JSON.stringify({
      model: model,
      max_tokens: 4000,
      messages: [{
        role: "user",
        content: [
          "아래 책마다 JSON 객체만 만들어 배열로 답하세요. 설명 문장은 쓰지 마세요.",
          "각 객체 필드:",
          "- isbn: 입력과 같은 값",
          "- moods: 다음 중 1~3개. " + MOODS.join(", "),
          "- situations: 이 책을 꺼내 읽기 좋은 상황, 한국어 짧은 문장 2개",
          "- highlight: 출판사 소개를 베끼지 않은 한 문장",
          "- song: { title, artist, reason }. 실존하는 곡만. reason은 왜 이 책과 맞는지 한 문장",
          JSON.stringify(payload)
        ].join("\n")
      }]
    })
  });
  if (!response.ok) throw new Error("Claude 요청 실패 " + response.status + " " + (await response.text()).slice(0, 300));
  const data = await response.json();
  const text = (data.content || []).map(function (block) { return block.text || ""; }).join("");
  const rows = extractJson(text);
  const byIsbn = new Map();
  rows.forEach(function (row) {
    if (row && row.isbn) byIsbn.set(String(row.isbn), row);
  });
  return byIsbn;
}

function applyRow(book, row) {
  const moods = cleanMoods(row.moods);
  const situations = Array.isArray(row.situations) ? row.situations.map(String).filter(Boolean).slice(0, 2) : [];
  const song = row.song || {};
  if (moods.length < 1 || situations.length < 2 || !row.highlight || !song.title || !song.artist) {
    throw new Error("필드가 부족합니다: " + book.isbn);
  }
  book.moods = moods;
  book.situations = situations;
  book.highlight = String(row.highlight);
  book.song = { title: String(song.title), artist: String(song.artist), reason: String(song.reason || "") };
  delete book.enrichError;
}

async function enrich(books, apiKey, model) {
  let filled = 0;
  for (let i = 0; i < books.length; i += BATCH) {
    const batch = books.slice(i, i + BATCH).filter(function (book) { return !isEnriched(book); });
    if (!batch.length) continue;
    try {
      const rows = await enrichBatch(batch, apiKey, model);
      batch.forEach(function (book) {
        const row = rows.get(book.isbn);
        if (!row) throw new Error("응답에 ISBN이 없습니다: " + book.isbn);
        applyRow(book, row);
        filled += 1;
      });
      console.log("Claude " + Math.min(i + BATCH, books.length) + "/" + books.length);
    } catch (error) {
      batch.forEach(function (book) { book.enrichError = error.message; });
      console.error("묶음 실패 " + batch[0].isbn + " ~ " + batch[batch.length - 1].isbn + ": " + error.message);
    }
    save(books);
    await sleep(800);
  }
  return filled;
}

async function main() {
  loadEnv(path.join(ROOT, ".env"));
  const aladinKey = process.env.ALADIN_TTB_KEY;
  const anthropicKey = process.env.ANTHROPIC_API_KEY;
  if (!aladinKey || !anthropicKey) {
    console.error(".env에 ALADIN_TTB_KEY와 ANTHROPIC_API_KEY가 필요합니다.");
    process.exit(1);
  }
  const model = process.env.CLAUDE_MODEL || "claude-haiku-4-5";
  const previous = loadPrevious();
  const collected = await collect(aladinKey);
  const books = collected.map(function (book) {
    const old = previous.get(book.isbn);
    if (!old) return book;
    return Object.assign({}, book, {
      moods: old.moods,
      situations: old.situations,
      highlight: old.highlight,
      song: old.song,
      enrichError: old.enrichError
    });
  });
  save(books);
  const filledNow = await enrich(books, anthropicKey, model);
  const enriched = books.filter(isEnriched).length;
  console.log("키워드 " + KEYWORDS.length + "개, 중복 제거 후 " + books.length + "권, Claude로 채워진 책 " + enriched + "권 (이번 실행 " + filledNow + "권)");
}

main().catch(function (error) {
  console.error(error.message || error);
  process.exit(1);
});
