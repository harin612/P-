(function () {
  var state = {
    text: "",
    image: null,
    results: [],
    selectedId: "",
    showNext: false,
    playingId: "",
    geminiNote: ""
  };
  var audio = { ctx: null, nodes: [] };
  var results = document.getElementById("results");
  var detail = document.getElementById("detail");
  var caption = document.getElementById("stage-caption");

  function picksToResults(picks) {
    return picks.map(function (pick) {
      var book = BOOKS.filter(function (item) { return item.id === pick.id; })[0];
      if (!book) return null;
      return {
        book: book,
        score: 1,
        hits: [],
        reason: pick.reason || "글과 사진을 함께 보고 고른 책입니다.",
        percent: 96
      };
    }).filter(Boolean).slice(0, 3);
  }

  function loadSaved() {
    var saved = null;
    try {
      saved = JSON.parse(sessionStorage.getItem("book-gyeol-query") || "null");
    } catch (error) {
      saved = null;
    }
    if (!saved || (!normalize(saved.text) && !saved.image && !Array.isArray(saved.picks) && !saved.geminiError)) {
      caption.textContent = "고를 단서가 없습니다. 첫 화면에서 단어나 장면을 남겨 주세요.";
      results.innerHTML = "";
      detail.hidden = true;
      return;
    }
    state.text = saved.text || "";
    state.image = saved.image;
    state.geminiNote = saved.geminiError || "";
    state.showNext = false;
    state.results = Array.isArray(saved.picks) ? picksToResults(saved.picks) : recommendBooks(state.text, state.image);
    state.selectedId = "";
    render();
  }

  results.addEventListener("click", function (event) {
    var card = event.target.closest("[data-book]");
    if (!card) return;
    stopSound();
    state.selectedId = card.getAttribute("data-book");
    state.showNext = false;
    render();
    var stage = document.getElementById("stage");
    if (stage) stage.scrollIntoView({ behavior: "smooth", block: "start" });
  });

  detail.addEventListener("click", function (event) {
    if (event.target.closest("[data-back]")) {
      stopSound();
      state.selectedId = "";
      render();
      return;
    }
    if (event.target.closest("[data-play]")) {
      var selected = state.results.filter(function (item) {
        return item.book.id === state.selectedId;
      })[0];
      if (state.playingId === selected.book.id) stopSound();
      else playSound(selected.song, selected.book.id);
      render();
    }
  });

  function render() {
    if (!state.results.length) {
      caption.textContent = state.geminiNote
        ? state.geminiNote
        : (state.image && state.image.unreadable
          ? state.image.sentence
          : "맞는 책이 없습니다.");
      results.innerHTML = "";
      results.hidden = false;
      detail.hidden = true;
      caption.hidden = false;
      markBookScreen(false);
      return;
    }
    var bits = [];
    if (normalize(state.text)) bits.push("단어 “" + state.text.trim() + "”");
    if (state.image) bits.push(state.image.sentence);
    var countName = { 1: "한", 2: "두", 3: "세" };
    var countLabel = (countName[state.results.length] || state.results.length) + " 권";
    caption.textContent = (state.geminiNote ? "제미나이 추천을 열지 못해 서재에서 골랐습니다. " : "") + bits.join(" ") + " 가까운 " + countLabel + "입니다. 책을 누르면 그 책의 화면으로 넘어갑니다.";

    assignAtmosphere(state.results);
    results.innerHTML = state.results.map(function (item) {
      var book = item.book;
      return (
        '<button class="card' + (book.id === state.selectedId ? " is-selected" : "") + '" type="button" data-book="' + book.id + '">' +
        '<img class="thumb' + (book.cover ? " is-cover" : "") + '" alt="" src="' + escapeHtml(book.cover || item.sceneUrl) + '"' + (book.cover ? "" : ' style="background:' + sceneBackground(book.colors) + ";object-position:" + sceneFocus(item.sceneUrl) + '"') + ">" +
        "<span><h3>" + escapeHtml(book.title) + "</h3>" +
        '<p class="meta">' + escapeHtml([book.author, book.publisher, book.year].filter(Boolean).join(" · ")) + "</p>" +
        labelLine(book) +
        '<p class="reason">' + escapeHtml(item.reason) + "</p></span>" +
        '<span class="score">유사도 ' + item.percent + "%</span></button>"
      );
    }).join("");

    var selected = state.results.filter(function (item) {
      return item.book.id === state.selectedId;
    })[0];
    var open = !!selected;
    results.hidden = open;
    caption.hidden = open;
    markBookScreen(open);
    if (!open) {
      detail.hidden = true;
      return;
    }
    detail.hidden = false;
    detail.innerHTML = renderDetail(selected);
  }

  function markBookScreen(open) {
    var stage = document.getElementById("stage");
    if (stage) stage.classList.toggle("is-book", open);
  }

  function labelLine(book) {
    var labels = [book.genre].concat(book.emotions || []).filter(Boolean);
    if (!labels.length) return "";
    return '<p class="meta">' + escapeHtml(labels.join(" · ")) + "</p>";
  }

  function factRow(label, value) {
    return "<div><dt>" + escapeHtml(label) + "</dt><dd>" + escapeHtml(value || "—") + "</dd></div>";
  }

  function playerMarkup(item) {
    var song = item.song || {};
    if (song.src) {
      return '<audio class="playbar" controls preload="metadata" src="' + escapeHtml(song.src) + '"></audio>';
    }
    var playing = state.playingId === item.book.id;
    var seconds = (song.notes || []).reduce(function (sum, note) {
      return sum + note.beats * (song.beat || 0);
    }, 0);
    return (
      '<div class="playbar playbar-made">' +
      '<button class="play" type="button" data-play>' + (playing ? "일시정지" : "재생") + "</button>" +
      '<div class="playbar-track"><i' +
      (playing ? ' class="is-on" style="animation-duration:' + Math.max(seconds, 1) + 's"' : "") +
      "></i></div></div>"
    );
  }

  function renderDetail(item) {
    var book = item.book;
    var emotions = (book.emotions || []).join(", ");
    return (
      '<section class="book-panel media-panel">' +
      '<div class="album"><img alt="' + escapeHtml(book.title) + '의 분위기" src="' + escapeHtml(item.sceneUrl) + '" style="object-position:' + sceneFocus(item.sceneUrl) + '"></div>' +
      playerMarkup(item) +
      "</section>" +
      '<section class="book-panel book-sheet"><h2>책의 정보</h2><dl>' +
      factRow("제목", book.title) +
      factRow("작가", book.author) +
      factRow("출판사", book.publisher) +
      factRow("출판년도", book.year) +
      factRow("장르", book.genre) +
      factRow("감정어", emotions) +
      "</dl></section>" +
      '<section class="book-panel book-sheet"><h2>' + (String(book.id || "").indexOf("cat-") === 0 ? "책 소개" : "줄거리") + '</h2><p class="summary">' + escapeHtml(book.summary || "") + "</p></section>" +
      '<button class="return-box" type="button" data-back>목록으로 돌아가기</button>'
    );
  }

  var MOOD_MUSIC = {
    wonder: { scale: [0, 2, 4, 7, 9], bpm: 72, base: 196, wave: "sine" },
    adventure: { scale: [0, 2, 4, 7, 9, 12], bpm: 104, base: 220, wave: "triangle" },
    hopeful: { scale: [0, 2, 4, 7, 9], bpm: 92, base: 247, wave: "sine" },
    cozy: { scale: [0, 3, 5, 7, 10], bpm: 66, base: 165, wave: "triangle" },
    quiet: { scale: [0, 2, 5, 7, 9], bpm: 58, base: 147, wave: "sine" },
    melancholy: { scale: [0, 2, 3, 7, 8], bpm: 62, base: 174, wave: "triangle" },
    romantic: { scale: [0, 2, 4, 7, 11], bpm: 74, base: 220, wave: "sine" },
    tense: { scale: [0, 1, 4, 6, 7], bpm: 124, base: 196, wave: "triangle" },
    dark: { scale: [0, 1, 5, 7, 8], bpm: 54, base: 131, wave: "triangle" },
    intellectual: { scale: [0, 2, 4, 5, 7, 9, 11], bpm: 78, base: 196, wave: "sine" },
    social: { scale: [0, 2, 4, 7, 9], bpm: 110, base: 262, wave: "triangle" }
  };

  var SCENE_FILES = {
    wonder: ["images/mood-wonder-1.jpg", "images/mood-wonder-2.jpg", "images/mood-wonder-3.jpg"],
    adventure: ["images/mood-adventure-1.jpg", "images/hobby-cosmos.jpg"],
    hopeful: ["images/mood-hopeful-1.jpg"],
    cozy: ["images/mood-cozy-1.jpg"],
    quiet: ["images/mood-quiet-1.jpg"],
    melancholy: ["images/mood-melancholy-1.jpg"],
    romantic: ["images/mood-romantic-1.jpg"],
    tense: ["images/mood-tense-1.jpg"],
    dark: ["images/mood-dark-1.jpg"],
    intellectual: ["images/mood-intellectual-1.jpg"],
    social: ["images/mood-social-1.jpg"]
  };

  var DISTINCT_SCENES = [
    "images/mood-wonder-2.jpg",
    "images/mood-wonder-1.jpg",
    "images/mood-adventure-1.jpg",
    "images/mood-intellectual-1.jpg",
    "images/mood-hopeful-1.jpg",
    "images/mood-cozy-1.jpg",
    "images/mood-quiet-1.jpg",
    "images/mood-social-1.jpg",
    "images/mood-romantic-1.jpg",
    "images/mood-melancholy-1.jpg",
    "images/mood-tense-1.jpg",
    "images/mood-dark-1.jpg",
    "images/hobby-cosmos.jpg"
  ];

  var SCENE_LOOK = {
    "images/mood-wonder-1.jpg": "night-mountains",
    "images/mood-wonder-3.jpg": "night-mountains"
  };

  var SCENE_NOTE = {
    "images/hobby-cosmos.jpg": "여행자들이 노을 속 도시와 설산, 하늘 위 비행기를 바라보는 장면입니다.",
    "images/mood-wonder-1.jpg": "눈 덮인 산 위로 은하수가 흐르는 장면입니다.",
    "images/mood-wonder-2.jpg": "언덕 위 망원경이 도시의 불빛과 별하늘을 바라보는 장면입니다.",
    "images/mood-wonder-3.jpg": "호수에 은하수가 비친 산골의 장면입니다.",
    "images/mood-adventure-1.jpg": "해 질 녘 산길이 멀리 열리는 장면입니다.",
    "images/mood-intellectual-1.jpg": "램프 아래 펼쳐 둔 책상의 장면입니다.",
    "images/mood-hopeful-1.jpg": "열린 지평선 위로 해가 올라오는 장면입니다.",
    "images/mood-cozy-1.jpg": "따뜻한 오후의 식탁과 창가 장면입니다.",
    "images/mood-quiet-1.jpg": "안개 낀 호수가 고요한 장면입니다.",
    "images/mood-social-1.jpg": "사람들이 둘러앉은 저녁 식탁의 장면입니다.",
    "images/mood-romantic-1.jpg": "노을 진 강가를 걷는 장면입니다.",
    "images/mood-melancholy-1.jpg": "비 오는 창밖으로 거리가 흐린 장면입니다.",
    "images/mood-tense-1.jpg": "좁은 밤골목에 붉은 불빛만 남은 장면입니다.",
    "images/mood-dark-1.jpg": "낮은 달만 남은 어두운 언덕의 장면입니다."
  };

  function assignAtmosphere(items) {
    var usedSongs = {};
    var usedScenes = {};
    var usedLooks = {};
    items.forEach(function (item) {
      item.song = pickSong(item.book, usedSongs);
      item.sceneUrl = sceneUrl(item.book, usedScenes, usedLooks);
      item.sceneNote = sceneNote(item.book, item.sceneUrl);
    });
  }

  function pickSong(book, used) {
    if (book.bgm) {
      return {
        title: book.title,
        src: book.bgm,
        lines: lyricLines(book),
        reason: "이 책에 붙여 둔 배경음입니다.",
        notes: []
      };
    }
    var song = composeSong(book);
    var signature = song.notes.map(function (note) {
      return note.freq;
    }).join(",");
    if (used[signature] && song.notes.length) {
      song.notes[0].freq = Math.round(song.notes[0].freq * 1.122 * 100) / 100;
      signature = song.notes.map(function (note) {
        return note.freq;
      }).join(",");
    }
    used[signature] = true;
    return song;
  }

  function composeSong(book) {
    var mood = (book.moods && book.moods[0]) || "quiet";
    var recipe = MOOD_MUSIC[mood] || MOOD_MUSIC.quiet;
    var source = String(book.lead || "") + " " + String(book.summary || "") + " " + String(book.title || "");
    var beat = 60 / recipe.bpm;
    var targetBeats = 16 / beat;
    var notes = [];
    var beats = 0;
    var index = 0;
    var guard = 0;
    while (beats < targetBeats - 0.01 && guard < 90) {
      var code = source.charCodeAt(index % Math.max(source.length, 1)) || 64;
      index += 1;
      guard += 1;
      if (code < 48) continue;
      var step = recipe.scale[code % recipe.scale.length];
      var octave = code % 7 === 0 ? 12 : 0;
      var freq = recipe.base * Math.pow(2, (step + octave) / 12);
      var noteBeats = 1;
      if (mood === "tense" && code % 2 === 0) noteBeats = 0.5;
      if ((mood === "quiet" || mood === "cozy" || mood === "wonder" || mood === "melancholy") && code % 5 === 0) noteBeats = 2;
      if (beats + noteBeats > targetBeats + 0.4) noteBeats = Math.max(0.5, targetBeats - beats);
      notes.push({ freq: Math.round(freq * 100) / 100, beats: noteBeats });
      beats += noteBeats;
    }
    return {
      title: book.title,
      lines: lyricLines(book),
      reason: "줄거리와 " + (MOOD_LABEL[mood] || "분위기") + "에서 작곡한 짧은 곡입니다.",
      notes: notes,
      beat: beat,
      base: recipe.base / 2,
      wave: recipe.wave,
      bpm: recipe.bpm
    };
  }

  function lyricLines(book) {
    var lines = [];
    function add(text) {
      var clean = String(text || "").replace(/^#+\s*/, "").replace(/\s+/g, " ").trim();
      if (!clean) return;
      if (lines.some(function (line) { return line === clean; })) return;
      if (clean.length > 48) clean = clean.slice(0, 48);
      lines.push(clean);
    }
    add(book.lead);
    (book.highlights || []).forEach(add);
    if (lines.length < 2) {
      String(book.summary || "").split(/[.!?。]/).forEach(add);
    }
    return lines.slice(0, 2);
  }

  function sceneChoices(book) {
    var files = [];
    function add(file) {
      if (file && files.indexOf(file) === -1) files.push(file);
    }
    if (book.id === "sangju-4") add("images/hobby-cosmos.jpg");
    (book.moods || ["quiet"]).forEach(function (mood) {
      (SCENE_FILES[mood] || []).forEach(function (file) {
        if (file !== "images/mood-wonder-3.jpg") add(file);
      });
    });
    DISTINCT_SCENES.forEach(add);
    return files;
  }

  function sceneUrl(book, used, usedLooks) {
    if (book.scene) {
      used[book.scene] = true;
      return book.scene;
    }
    var list = sceneChoices(book);
    var chosen = list[0];
    for (var i = 0; i < list.length; i += 1) {
      var file = list[i];
      var look = SCENE_LOOK[file] || file;
      if (!used[file] && !usedLooks[look]) {
        chosen = file;
        break;
      }
    }
    used[chosen] = true;
    usedLooks[SCENE_LOOK[chosen] || chosen] = true;
    return chosen;
  }

  function sceneFocus(url) {
    if (String(url).indexOf("wonder-2") !== -1) return "16% center";
    if (String(url).indexOf("hobby-cosmos") !== -1) return "32% center";
    return "center";
  }

  function sceneNote(book, sceneUrl) {
    if (book.scene) return "이 책의 문장으로 만든 장면입니다.";
    var sentence = SCENE_NOTE[sceneUrl] || "이 책의 분위기에 맞춰 고른 장면입니다.";
    if (book.id === "sangju-4") sentence += " 일상의 취미가 우주까지 이어지는 책의 결입니다.";
    return sentence;
  }

  function placeMarkup(place) {
    return (
      '<a class="place" href="' + place.href + '" target="_blank" rel="noopener noreferrer">' +
      "<small>" + escapeHtml(place.kind) + "</small><strong>" + escapeHtml(place.name) + "</strong><span>" + escapeHtml(place.detail) + "</span></a>"
    );
  }

  function playSound(song, bookId) {
    stopSound();
    if (song && song.src) {
      var el = new Audio(song.src);
      el.volume = 0.9;
      audio.el = el;
      state.playingId = bookId;
      el.addEventListener("ended", function () {
        if (state.playingId === bookId) {
          stopSound();
          render();
        }
      });
      el.play();
      return;
    }
    var Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx || !song || !song.notes.length) return;
    if (!audio.ctx) audio.ctx = new Ctx();
    var ctx = audio.ctx;
    if (ctx.state === "suspended") ctx.resume();
    var now = ctx.currentTime + 0.05;
    var master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, now);
    master.gain.exponentialRampToValueAtTime(0.22, now + 0.35);
    master.connect(ctx.destination);

    var cursor = now;
    song.notes.forEach(function (note) {
      var dur = Math.max(0.12, note.beats * song.beat);
      var osc = ctx.createOscillator();
      osc.type = song.wave;
      osc.frequency.setValueAtTime(note.freq, cursor);
      var gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, cursor);
      gain.gain.exponentialRampToValueAtTime(0.2, cursor + Math.min(0.06, dur * 0.3));
      gain.gain.exponentialRampToValueAtTime(0.0001, cursor + dur * 0.96);
      osc.connect(gain);
      gain.connect(master);
      osc.start(cursor);
      osc.stop(cursor + dur);
      audio.nodes.push(osc);
      cursor += dur;
    });

    var pad = ctx.createOscillator();
    pad.type = "sine";
    pad.frequency.value = song.base;
    var padGain = ctx.createGain();
    padGain.gain.setValueAtTime(0.05, now);
    pad.connect(padGain);
    padGain.connect(master);
    pad.start(now);
    pad.stop(cursor);
    audio.nodes.push(pad);

    master.gain.setValueAtTime(0.22, Math.max(now + 0.4, cursor - 0.7));
    master.gain.exponentialRampToValueAtTime(0.0001, cursor);
    audio.nodes.push(master);
    audio.master = master;
    state.playingId = bookId;
    audio.stopTimer = setTimeout(function () {
      if (state.playingId === bookId) {
        stopSound();
        render();
      }
    }, (cursor - ctx.currentTime) * 1000 + 80);
  }

  function stopSound() {
    Array.prototype.forEach.call(document.querySelectorAll("audio"), function (el) {
      el.pause();
    });
    if (audio.el) {
      audio.el.pause();
      audio.el = null;
    }
    if (audio.stopTimer) {
      clearTimeout(audio.stopTimer);
      audio.stopTimer = null;
    }
    if (audio.ctx && audio.master) {
      var now = audio.ctx.currentTime;
      audio.master.gain.cancelScheduledValues(now);
      audio.master.gain.setValueAtTime(Math.max(audio.master.gain.value, 0.0001), now);
      audio.master.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
    }
    var nodes = audio.nodes.slice();
    setTimeout(function () {
      nodes.forEach(function (node) {
        try {
          if (node.stop) node.stop();
          node.disconnect();
        } catch (error) {
          /* 이미 멈춘 노드 */
        }
      });
    }, 220);
    audio.nodes = [];
    audio.master = null;
    state.playingId = "";
  }

  function sceneBackground(colors) {
    return "linear-gradient(145deg, " + colors[0] + " 0%, " + colors[1] + " 58%, " + colors[2] + " 100%)";
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, function (char) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char];
    });
  }

  window.stopBookSound = stopSound;
  window.addEventListener("pagehide", stopSound);
  window.showBookResults = loadSaved;
  if (!document.getElementById("search-form")) loadSaved();
})();
