var MOOD_LABEL = {
  melancholy: "멜랑콜리",
  cozy: "포근함",
  tense: "긴장",
  wonder: "경이",
  hopeful: "희망",
  quiet: "고요",
  adventure: "모험",
  social: "사람 사이",
  dark: "어둠",
  romantic: "설렘",
  intellectual: "사유"
};

var SYNONYMS = {
  슬픈: ["상실", "이별", "멜랑콜리", "melancholy"],
  슬플: ["상실", "이별", "melancholy"],
  우울: ["위로", "melancholy", "quiet"],
  외로: ["고독", "외로움", "quiet"],
  따뜻: ["따뜻", "위로", "cozy", "hopeful"],
  포근: ["위로", "cozy"],
  힐링: ["위로", "힐링", "cozy"],
  위로: ["위로"],
  무섭: ["스릴", "tense", "dark"],
  공포: ["스릴", "tense", "dark"],
  소름: ["스릴", "tense"],
  긴장: ["긴장", "스릴", "tense"],
  추리: ["추리", "스릴", "tense"],
  반전: ["반전", "스릴"],
  생각: ["생각", "인문", "intellectual"],
  철학: ["철학", "intellectual"],
  공부: ["인문", "intellectual"],
  우주: ["우주", "SF", "wonder"],
  과학: ["과학", "SF", "intellectual"],
  미래: ["미래", "SF"],
  마법: ["마법", "판타지", "adventure"],
  판타지: ["판타지", "모험"],
  모험: ["모험", "adventure"],
  여행: ["여행", "모험"],
  사랑: ["사랑", "romantic"],
  연애: ["사랑", "이별", "romantic"],
  이별: ["이별", "상실"],
  청춘: ["청춘", "성장"],
  성장: ["성장"],
  역사: ["역사", "social"],
  전쟁: ["역사", "dark"],
  가족: ["가족", "social"],
  여자: ["여성"],
  페미: ["여성", "사회"],
  사회: ["사회", "social"],
  감시: ["감시", "디스토피아"],
  비: ["비", "밤", "melancholy"],
  밤: ["밤", "quiet"],
  여름: ["청춘", "일상"],
  눈: ["눈", "애도", "quiet"],
  제주: ["제주"],
  꿈: ["꿈", "판타지"],
  도서관: ["도서관", "후회"],
  후회: ["후회", "선택"]
};

var POPULAR_QUERIES = [
  ["따뜻한 위로", 100],
  ["비 오는 밤", 97],
  ["사랑", 94],
  ["힐링", 90],
  ["추리", 86],
  ["역사", 82],
  ["청춘", 78],
  ["우주", 74],
  ["가족", 70],
  ["판타지", 66],
  ["에세이", 62],
  ["시", 58],
  ["성장", 54],
  ["여행", 50],
  ["밤", 46]
];

function todayKey(date) {
  var day = date || new Date();
  var month = String(day.getMonth() + 1);
  var dateNum = String(day.getDate());
  if (month.length < 2) month = "0" + month;
  if (dateNum.length < 2) dateNum = "0" + dateNum;
  return day.getFullYear() + "-" + month + "-" + dateNum;
}

function readDailyCounts() {
  try {
    return JSON.parse(localStorage.getItem("book-gyeol-daily") || "{}");
  } catch (error) {
    return {};
  }
}

function searchWords(text) {
  var seen = {};
  var words = [];
  String(text || "").split(/[\s,，、]+/).forEach(function (part) {
    var word = part.trim();
    if (!word || seen[word]) return;
    seen[word] = true;
    words.push(word);
  });
  return words;
}

function rememberSearch(text) {
  var words = searchWords(text);
  if (!words.length) return;
  var all = readDailyCounts();
  var key = todayKey();
  if (!all[key]) all[key] = {};
  words.forEach(function (word) {
    all[key][word] = (all[key][word] || 0) + 1;
  });
  Object.keys(all).sort().slice(0, -14).forEach(function (old) {
    delete all[old];
  });
  try {
    localStorage.setItem("book-gyeol-daily", JSON.stringify(all));
  } catch (error) {
    /* 저장 공간이 없으면 이번 검색만 반영하지 않습니다. */
  }
}

function wordsFromCounts(counts) {
  var totals = {};
  Object.keys(counts || {}).forEach(function (stored) {
    searchWords(stored).forEach(function (word) {
      totals[word] = (totals[word] || 0) + counts[stored];
    });
  });
  var ranked = Object.keys(totals).filter(function (word) {
    return totals[word] >= 2 && recommendBooks(word).length > 0;
  }).map(function (word) {
    return { word: word, score: totals[word] };
  });
  ranked.sort(function (a, b) {
    if (b.score !== a.score) return b.score - a.score;
    return a.word < b.word ? -1 : 1;
  });
  return ranked.slice(0, 5).map(function (item) {
    return item.word;
  });
}

function dailyExamples(date) {
  var all = readDailyCounts();
  var today = todayKey(date);
  if (all[today] && Object.keys(all[today]).length) return wordsFromCounts(all[today]);
  var previous = Object.keys(all).filter(function (key) {
    return key < today;
  }).sort().reverse();
  for (var index = 0; index < previous.length; index += 1) {
    var words = wordsFromCounts(all[previous[index]]);
    if (words.length) return words;
  }
  return [];
}

var EXAMPLES = dailyExamples();

var EXPRESSION_MOODS = {
  happy: ["hopeful", "social"],
  sad: ["melancholy"],
  angry: ["tense"],
  fearful: ["tense"],
  surprised: ["wonder"],
  neutral: ["quiet"],
  disgusted: ["tense"]
};

var EXPRESSION_PHRASE = {
  happy: "기쁜 표정",
  sad: "슬픈 표정",
  angry: "화난 표정",
  fearful: "두려운 표정",
  surprised: "놀란 표정",
  neutral: "무표정",
  disgusted: "불쾌한 표정"
};

function normalize(text) {
  return String(text || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function collectSignals(text) {
  var raw = normalize(text);
  var tokens = raw.split(/[\s,./!?~]+/).filter(Boolean);
  var signals = {};
  tokens.forEach(function (token) {
    signals[token] = true;
  });
  Object.keys(SYNONYMS).forEach(function (phrase) {
    if (raw.indexOf(phrase) !== -1) {
      SYNONYMS[phrase].forEach(function (mapped) {
        signals[mapped] = true;
      });
    }
  });
  return { raw: raw, tokens: tokens, signals: signals };
}

var SCENE_LABELS = {
  daisy: { words: ["꽃"], moods: ["quiet"] },
  "yellow lady's slipper": { words: ["꽃"], moods: ["quiet"] },
  vase: { words: ["꽃"], moods: ["quiet"] },
  pot: { words: ["꽃"], moods: ["quiet"] },
  greenhouse: { words: ["꽃"], moods: ["quiet"] },
  "coral fungus": { words: ["꽃"], moods: ["quiet"] },
  agaric: { words: ["꽃"], moods: ["quiet"] },
  mushroom: { words: ["숲"], moods: ["quiet"] },
  lakeside: { words: ["바다"], moods: ["quiet"] },
  seashore: { words: ["바다"], moods: ["wonder"] },
  sandbar: { words: ["바다"], moods: ["quiet"] },
  breakwater: { words: ["바다"], moods: ["quiet"] },
  pier: { words: ["바다"], moods: ["quiet"] },
  dock: { words: ["바다"], moods: ["adventure"] },
  fountain: { words: ["바다"], moods: ["quiet"] },
  geyser: { words: ["바다"], moods: ["wonder"] },
  "coral reef": { words: ["바다"], moods: ["wonder"] },
  schooner: { words: ["바다", "여행"], moods: ["adventure"] },
  yawl: { words: ["바다"], moods: ["adventure"] },
  catamaran: { words: ["바다"], moods: ["adventure"] },
  trimaran: { words: ["바다"], moods: ["adventure"] },
  canoe: { words: ["바다", "여행"], moods: ["adventure"] },
  wreck: { words: ["바다"], moods: ["melancholy"] },
  alp: { words: ["산"], moods: ["wonder"] },
  cliff: { words: ["산"], moods: ["wonder"] },
  valley: { words: ["산"], moods: ["quiet"] },
  volcano: { words: ["산"], moods: ["tense"] },
  promontory: { words: ["산"], moods: ["wonder"] },
  barn: { words: ["숲"], moods: ["quiet"] },
  library: { words: ["도서관", "책"], moods: ["intellectual", "quiet"] },
  bookshop: { words: ["책"], moods: ["intellectual", "quiet"] },
  bookcase: { words: ["책"], moods: ["intellectual", "quiet"] },
  "book jacket": { words: ["책"], moods: ["intellectual"] },
  "comic book": { words: ["책"], moods: ["wonder"] },
  notebook: { words: ["책", "일기"], moods: ["quiet", "intellectual"] },
  "pencil box": { words: ["책"], moods: ["quiet"] },
  ballpoint: { words: ["일기"], moods: ["quiet"] },
  envelope: { words: ["편지"], moods: ["quiet"] },
  "crossword puzzle": { words: ["생각"], moods: ["intellectual"] },
  "typewriter keyboard": { words: ["책"], moods: ["intellectual"] },
  candle: { words: ["밤"], moods: ["quiet"] },
  torch: { words: ["밤"], moods: ["tense"] },
  lampshade: { words: ["밤"], moods: ["cozy"] },
  "table lamp": { words: ["밤"], moods: ["cozy"] },
  spotlight: { words: ["밤"], moods: ["tense"] },
  "jack-o'-lantern": { words: ["밤"], moods: ["tense"] },
  umbrella: { words: ["비", "밤"], moods: ["melancholy"] },
  "window shade": { words: ["창"], moods: ["quiet"] },
  "window screen": { words: ["창"], moods: ["quiet"] },
  "shower curtain": { words: ["창"], moods: ["quiet"] },
  quilt: { words: ["일상"], moods: ["cozy"] },
  pillow: { words: ["일상"], moods: ["cozy"] },
  "four-poster": { words: ["일상"], moods: ["cozy"] },
  "park bench": { words: ["일상"], moods: ["quiet"] },
  "dining table": { words: ["가족", "일상"], moods: ["social", "cozy"] },
  "coffee mug": { words: ["일상"], moods: ["cozy"] },
  teapot: { words: ["일상"], moods: ["cozy"] },
  cup: { words: ["일상"], moods: ["cozy"] },
  espresso: { words: ["일상"], moods: ["cozy"] },
  restaurant: { words: ["일상"], moods: ["social"] },
  bakery: { words: ["일상"], moods: ["cozy"] },
  cradle: { words: ["가족"], moods: ["hopeful"] },
  crib: { words: ["가족"], moods: ["hopeful"] },
  bassinet: { words: ["가족"], moods: ["hopeful"] },
  teddy: { words: ["가족"], moods: ["cozy"] },
  castle: { words: ["역사"], moods: ["intellectual"] },
  palace: { words: ["역사"], moods: ["wonder"] },
  monastery: { words: ["역사"], moods: ["quiet"] },
  church: { words: ["역사"], moods: ["quiet"] },
  mosque: { words: ["역사"], moods: ["quiet"] },
  "military uniform": { words: ["전쟁", "역사"], moods: ["tense"] },
  tank: { words: ["전쟁"], moods: ["tense", "dark"] },
  cannon: { words: ["전쟁", "역사"], moods: ["tense"] },
  "assault rifle": { words: ["전쟁"], moods: ["tense", "dark"] },
  rifle: { words: ["전쟁"], moods: ["tense"] },
  warplane: { words: ["전쟁"], moods: ["tense"] },
  "aircraft carrier": { words: ["전쟁"], moods: ["tense"] },
  missile: { words: ["전쟁"], moods: ["tense", "dark"] },
  "space shuttle": { words: ["우주"], moods: ["wonder"] },
  planetarium: { words: ["우주", "별"], moods: ["wonder", "intellectual"] },
  "radio telescope": { words: ["우주", "별"], moods: ["wonder", "intellectual"] },
  "analog clock": { words: ["시간"], moods: ["quiet"] },
  "digital clock": { words: ["시간"], moods: ["quiet"] },
  "wall clock": { words: ["시간"], moods: ["quiet"] },
  hourglass: { words: ["시간"], moods: ["quiet"] },
  sundial: { words: ["시간"], moods: ["quiet"] },
  streetcar: { words: ["여행"], moods: ["adventure"] },
  trolleybus: { words: ["여행"], moods: ["adventure"] },
  cab: { words: ["여행"], moods: ["adventure"] },
  violin: { words: ["마음"], moods: ["melancholy"] },
  cello: { words: ["마음"], moods: ["melancholy"] },
  harp: { words: ["마음"], moods: ["quiet"] },
  "grand piano": { words: ["마음"], moods: ["quiet"] },
  "acoustic guitar": { words: ["청춘"], moods: ["hopeful"] },
  stage: { words: ["청춘"], moods: ["hopeful"] },
  cinema: { words: ["밤"], moods: ["quiet"] },
  mask: { words: ["밤"], moods: ["tense"] },
  cobweb: { words: ["밤"], moods: ["tense", "dark"] }
};

function interpretScene(labels) {
  var words = [];
  var moods = [];
  function add(entry) {
    (entry.words || []).forEach(function (word) {
      if (words.indexOf(word) === -1) words.push(word);
    });
    (entry.moods || []).forEach(function (mood) {
      if (moods.indexOf(mood) === -1) moods.push(mood);
    });
  }
  (labels || []).forEach(function (label) {
    var phrase = String(label || "").toLowerCase().replace(/[^a-z'\-\s]/g, " ").replace(/\s+/g, " ").trim();
    if (!phrase) return;
    if (SCENE_LABELS[phrase]) add(SCENE_LABELS[phrase]);
    phrase.split(" ").forEach(function (part) {
      var key = part.replace(/[^a-z]/g, "");
      if (key && SCENE_LABELS[key]) add(SCENE_LABELS[key]);
    });
  });
  return { words: words.slice(0, 4), moods: moods.slice(0, 3) };
}

function tagHit(book, signals, raw) {
  var hits = [];
  book.tags.forEach(function (tag) {
    var folded = tag.toLowerCase();
    if (signals[folded] || (folded.length > 1 && raw.indexOf(folded) !== -1)) {
      hits.push(tag);
    }
  });
  book.moods.forEach(function (mood) {
    if (signals[mood]) hits.push(MOOD_LABEL[mood]);
  });
  return hits;
}

function buildReason(book, hits, image) {
  var parts = [];
  var uniqueHits = hits.filter(function (hit, index) {
    return hits.indexOf(hit) === index;
  }).slice(0, 3);
  if (uniqueHits.length) {
    parts.push(uniqueHits.join(" · ") + " 쪽과 가깝습니다.");
  }
  if (image && image.analyzed) {
    if (image.sceneWords && image.sceneWords.length) {
      parts.push("사진에서 " + image.sceneWords.join(" · ") + "을 읽었습니다.");
    }
    if (image.text) parts.push("사진에서 읽은 글은 「" + image.text + "」입니다.");
    if (image.expression && EXPRESSION_PHRASE[image.expression]) {
      parts.push("표정은 " + EXPRESSION_PHRASE[image.expression] + "입니다.");
    }
    if (image.unreadable) parts.push("사진은 장면으로 읽지 못했습니다.");
  } else if (image && image.moods) {
    var shared = book.moods.filter(function (mood) {
      return image.moods.indexOf(mood) !== -1;
    });
    if (shared.length) {
      parts.push(
        "사진의 분위기는 " +
          shared.map(function (mood) {
            return MOOD_LABEL[mood];
          }).join(", ") +
          "입니다."
      );
    }
  }
  if (!parts.length) parts.push("서재 안에서 지금 입력과 가장 덜 먼 책입니다.");
  return parts.join(" ");
}

function recommendBooks(text, image) {
  var parsed = collectSignals(text);
  var hasText = parsed.raw.length > 0;
  var hasImage = imageHasSignal(image);
  if (!hasText && !hasImage) return [];

  var ranked = BOOKS.map(function (book) {
    var hits = hasText ? tagHit(book, parsed.signals, parsed.raw) : [];
    var score = hits.length * 4;
    if (hasText && book.title) {
      parsed.tokens.forEach(function (token) {
        if (token.length >= 2 && book.title.indexOf(token) !== -1) score += 8;
      });
    }
    if (hasImage) {
      if (image.text) {
        var parsedImage = collectSignals(image.text);
        var imageHits = tagHit(book, parsedImage.signals, parsedImage.raw);
        imageHits.forEach(function (hit) {
          if (hits.indexOf(hit) === -1) hits.push(hit);
        });
        score += imageHits.length * 4;
      }
      var sceneWords = image.sceneWords || [];
      if (sceneWords.length) {
        var parsedScene = collectSignals(sceneWords.join(" "));
        var sceneHits = tagHit(book, parsedScene.signals, parsedScene.raw);
        sceneHits.forEach(function (hit) {
          if (hits.indexOf(hit) === -1) hits.push(hit);
        });
        score += sceneHits.length * 4;
        sceneWords.forEach(function (word) {
          if (word.length >= 2 && book.title && book.title.indexOf(word) !== -1) score += 8;
          if (word.length >= 2 && book.summary && book.summary.indexOf(word) !== -1) score += 3;
        });
      }
      var expressionMoods = image.expressionMoods || [];
      if (expressionMoods.length) {
        var expressionHits = book.moods.filter(function (mood) {
          return expressionMoods.indexOf(mood) !== -1;
        }).length;
        score += expressionHits * 8;
      } else {
        var moodHits = book.moods.filter(function (mood) {
          return (image.moods || []).indexOf(mood) !== -1;
        }).length;
        score += moodHits * 5;
      }
    }
    return {
      book: book,
      score: score,
      hits: hits,
      reason: buildReason(book, hits, image)
    };
  });

  ranked.sort(function (a, b) {
    if (b.score !== a.score) return b.score - a.score;
    var aCurated = !a.book.loans;
    var bCurated = !b.book.loans;
    if (aCurated !== bCurated) return aCurated ? -1 : 1;
    return (b.book.loans || 0) - (a.book.loans || 0);
  });

  var matched = ranked.filter(function (item) {
    return item.score > 0;
  });
  if (!matched.length) return [];

  var best = matched[0].score;
  return matched.slice(0, 3).map(function (item) {
    item.percent = Math.max(48, Math.min(98, Math.round((item.score / best) * 96)));
    return item;
  });
}

function shopsFor(book) {
  var query = encodeURIComponent(book.buyQuery || book.title);
  return [
    {
      kind: "서점",
      name: "교보문고",
      detail: "매장과 온라인에서 재고를 확인할 수 있습니다.",
      href: "https://search.kyobobook.co.kr/search?keyword=" + query + "&gbCode=TOT&target=total"
    },
    {
      kind: "서점",
      name: "예스24",
      detail: "가격과 출고를 비교해 보기 좋습니다.",
      href: "https://www.yes24.com/Product/Search?domain=BOOK&query=" + query
    },
    {
      kind: "서점",
      name: "알라딘",
      detail: "중고와 새 책을 함께 볼 수 있습니다.",
      href: "https://www.aladin.co.kr/search/wsearchresult.aspx?SearchTarget=Book&SearchWord=" + query
    },
    {
      kind: "전자책",
      name: "리디",
      detail: "바로 읽고 싶을 때 전자책을 찾아봅니다.",
      href: "https://ridibooks.com/search?q=" + query
    }
  ];
}

function clubsFor(book) {
  var query = encodeURIComponent(book.title + " 독서모임");
  return [
    {
      kind: "모임",
      name: "트레바리",
      detail: book.club + "에 잘 맞습니다.",
      href: "https://trevari.co.kr/"
    },
    {
      kind: "모임",
      name: "문토",
      detail: "온라인과 동네 모임이 함께 있습니다. 책 제목으로 검색해 보세요.",
      href: "https://www.munto.kr/"
    },
    {
      kind: "검색",
      name: "지금 열리는 모임",
      detail: "네이버에서 같은 책을 읽는 모임을 찾습니다.",
      href: "https://search.naver.com/search.naver?query=" + query
    }
  ];
}

function imageHasSignal(image) {
  if (!image || image.unreadable) return false;
  if (image.text) return true;
  if (image.sceneWords && image.sceneWords.length) return true;
  if (image.expressionMoods && image.expressionMoods.length) return true;
  return !!(image.moods && image.moods.length);
}

function describePhoto(text, expression, sceneWords) {
  var parts = [];
  if (sceneWords && sceneWords.length) parts.push(sceneWords.join(" · "));
  if (text) parts.push("「" + text + "」라는 글");
  if (expression && EXPRESSION_PHRASE[expression]) parts.push(EXPRESSION_PHRASE[expression]);
  if (!parts.length) return "사진에서 장면, 글, 얼굴을 읽지 못했습니다.";
  return "사진에서 " + parts.join(", ") + "을 읽었습니다.";
}

function readImageMood(extra) {
  extra = extra || {};
  var text = String(extra.text || "").replace(/\s+/g, " ").trim().slice(0, 40);
  var expression = extra.expression && EXPRESSION_MOODS[extra.expression] ? extra.expression : null;
  var expressionMoods = expression ? EXPRESSION_MOODS[expression].slice() : [];
  var scene = interpretScene(extra.labels);
  var unreadable = !text && !expression && !scene.words.length && !scene.moods.length;
  return {
    moods: expressionMoods.length ? expressionMoods : scene.moods,
    sceneWords: scene.words,
    expressionMoods: expressionMoods,
    text: text,
    expression: expression,
    analyzed: true,
    unreadable: unreadable,
    sentence: describePhoto(text, expression, scene.words)
  };
}
