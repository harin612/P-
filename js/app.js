(function () {
  var state = {
    text: "",
    image: null,
    previewUrl: "",
    photoFile: null,
    photoKeywords: "",
    sampleId: ""
  };

  var analysisToken = 0;
  var ocrWorkerPromise = null;
  var faceReady = null;

  var form = document.getElementById("search-form");
  var query = document.getElementById("query");
  var note = document.getElementById("form-note");
  var noteText = document.getElementById("form-note-text");
  var spinner = document.getElementById("spinner");
  var queryRow = document.getElementById("query-row");
  var fileInput = document.getElementById("file");
  var dropzone = document.getElementById("dropzone");
  var preview = document.getElementById("preview");
  var photoFrame = document.getElementById("photo-frame");
  var previewImg = document.getElementById("preview-img");
  var photoKeywords = document.getElementById("photo-keywords");
  var sceneReady = null;

  document.getElementById("shelf-count").textContent = "서재 " + BOOKS.length + "권";

  function renderExamples() {
    document.getElementById("example-chips").innerHTML = dailyExamples().map(function (example) {
      return '<button class="chip" type="button" data-example="' + escapeHtml(example) + '">' + escapeHtml(example) + "</button>";
    }).join("");
  }

  renderExamples();

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    state.text = query.value;
    openResults();
  });

  query.addEventListener("keydown", function (event) {
    if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    form.requestSubmit();
  });

  document.getElementById("example-chips").addEventListener("click", function (event) {
    var chip = event.target.closest("[data-example]");
    if (!chip) return;
    query.value = chip.getAttribute("data-example");
    state.text = query.value;
    setPressed(document.getElementById("example-chips"), "[data-example]", chip.getAttribute("data-example"), "data-example");
    openResults();
  });

  document.getElementById("add-photo").addEventListener("click", function () {
    fileInput.click();
  });

  dropzone.addEventListener("click", function (event) {
    if (event.target.closest("button")) return;
    fileInput.click();
  });
  dropzone.addEventListener("keydown", function (event) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      fileInput.click();
    }
  });
  var composer = form.closest(".composer");
  var dragDepth = 0;

  function dragHasFile(event) {
    var types = event.dataTransfer && event.dataTransfer.types;
    return types && Array.prototype.indexOf.call(types, "Files") !== -1;
  }

  ["dragenter", "dragover"].forEach(function (name) {
    composer.addEventListener(name, function (event) {
      if (!dragHasFile(event)) return;
      event.preventDefault();
      if (name === "dragenter") dragDepth += 1;
      composer.classList.add("is-over");
    });
  });
  composer.addEventListener("dragleave", function () {
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) composer.classList.remove("is-over");
  });
  composer.addEventListener("drop", function (event) {
    if (!dragHasFile(event)) return;
    event.preventDefault();
    dragDepth = 0;
    composer.classList.remove("is-over");
    var file = event.dataTransfer.files && event.dataTransfer.files[0];
    if (file) readFile(file, true);
  });
  ["dragover", "drop"].forEach(function (name) {
    document.addEventListener(name, function (event) {
      if (dragHasFile(event)) event.preventDefault();
    });
  });
  fileInput.addEventListener("change", function () {
    if (fileInput.files[0]) readFile(fileInput.files[0]);
  });
  document.getElementById("clear-photo").addEventListener("click", function (event) {
    event.stopPropagation();
    analysisToken += 1;
    state.photoFile = null;
    clearUploadedPreview();
    if (!state.sampleId) {
      state.image = null;
      setStatus("", false);
    }
  });

  function openResults() {
    state.text = query.value;
    if (!normalize(state.text) && !state.photoFile && !state.image) {
      setStatus("단어나 장면 중 하나는 있어야 책을 고를 수 있습니다.", false);
      return;
    }
    setStatus("추천 책을 고르는 중입니다.", true);
    var typed = state.text || "";
    var payload = { text: state.photoKeywords ? (typed ? typed + "\n" + state.photoKeywords : state.photoKeywords) : typed };
    var ready = state.photoFile ? filePayload(state.photoFile) : Promise.resolve(null);
    ready.then(function (image) {
      if (image) payload.image = image;
      return fetch("/api/recommend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      }).then(function (response) {
        return response.json();
      });
    }).then(function (body) {
      if (body && body.quota) {
        finishSearch(null, "제미나이 추천을 열지 못했습니다.");
        return;
      }
      finishSearch(body && body.ok && Array.isArray(body.picks) ? body.picks : null, body && body.error);
    }).catch(function () {
      finishSearch(null, "제미나이에 연결하지 못했습니다.");
    });
  }

  function searchFoundBooks(picks) {
    if (Array.isArray(picks)) {
      return picks.some(function (pick) {
        return BOOKS.some(function (book) { return book.id === pick.id; });
      });
    }
    return recommendBooks(state.text, state.image).length > 0;
  }

  function finishSearch(picks, error) {
    var saved = { text: state.text, image: state.image };
    if (picks) saved.picks = picks;
    else saved.geminiError = error || "제미나이 추천을 열지 못했습니다.";
    sessionStorage.setItem("book-gyeol-query", JSON.stringify(saved));
    if (normalize(state.text) && searchFoundBooks(picks)) {
      rememberSearch(state.text);
      renderExamples();
    }
    setStatus("", false);
    var stage = document.getElementById("stage");
    var finder = document.getElementById("finder");
    if (stage && finder && window.showBookResults) {
      finder.hidden = true;
      stage.hidden = false;
      window.showBookResults();
      stage.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    location.href = "results.html";
  }

  function filePayload(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () {
        var data = String(reader.result || "");
        var comma = data.indexOf(",");
        resolve({ mime: file.type || "image/jpeg", data: comma >= 0 ? data.slice(comma + 1) : data });
      };
      reader.onerror = function () { reject(new Error("사진을 읽지 못했습니다.")); };
      reader.readAsDataURL(file);
    });
  }

  function applyKeywords(keywords) {
    var seen = {};
    var extra = [];
    keywords.forEach(function (word) {
      word = String(word || "").trim();
      if (!word || seen[word]) return;
      seen[word] = true;
      extra.push(word);
    });
    if (!extra.length) return;
    state.photoKeywords = "이미지 해석: " + extra.join(", ");
    if (photoKeywords) {
      photoKeywords.textContent = state.photoKeywords;
      photoKeywords.hidden = false;
    }
  }

  function setStatus(message, busy) {
    if (spinner) spinner.hidden = !busy;
    if (noteText) noteText.textContent = message || "";
    if (note) note.hidden = !busy && !message;
  }

  function showPhoto(file) {
    var url = URL.createObjectURL(file);
    clearUploadedPreview();
    state.photoFile = file;
    state.sampleId = "";
    state.previewUrl = url;
    previewImg.onload = fitPhoto;
    previewImg.src = url;
    previewImg.alt = file.name + " 미리보기";
    preview.hidden = false;
    if (queryRow) queryRow.classList.add("has-photo");
  }

  function fitPhoto() {
    var naturalWidth = previewImg.naturalWidth;
    var naturalHeight = previewImg.naturalHeight;
    if (!naturalWidth || !naturalHeight) return;
    var maxHeight = query ? query.clientHeight : 174;
    var maxWidth = queryRow ? Math.max(96, Math.round(queryRow.clientWidth * 0.45)) : 240;
    var width = maxHeight * (naturalWidth / naturalHeight);
    var height = maxHeight;
    if (width > maxWidth) {
      width = maxWidth;
      height = width * (naturalHeight / naturalWidth);
    }
    var fittedWidth = Math.max(1, Math.round(width));
    var fittedHeight = Math.max(1, Math.round(height));
    if (photoFrame) {
      photoFrame.style.width = fittedWidth + "px";
      photoFrame.style.height = fittedHeight + "px";
    }
  }

  function readFile(file) {
    if (!file.type || file.type.indexOf("image/") !== 0) {
      setStatus("이미지 파일만 장면으로 읽을 수 있습니다.", false);
      return;
    }
    showPhoto(file);
    var token = analysisToken + 1;
    analysisToken = token;
    setStatus("사진의 분위기를 읽고 있습니다", true);
    filePayload(file).then(function (image) {
      return fetch("/api/recommend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ purpose: "keywords", text: query.value || "", image: image })
      }).then(function (response) {
        return response.json();
      });
    }).then(function (body) {
      if (token !== analysisToken) return;
      if (body && body.quota) {
        setStatus("잠시 후에 다시 시도해 주세요.", false);
        return;
      }
      if (body && body.ok && Array.isArray(body.keywords)) applyKeywords(body.keywords);
      setStatus("", false);
    }).catch(function () {
      if (token !== analysisToken) return;
      setStatus("사진의 분위기를 읽지 못했습니다.", false);
    });
  }

  function readPhotoSignals(image) {
    return Promise.all([
      readPhotoText(image).catch(function () { return ""; }),
      readPhotoExpression(image).catch(function () { return null; }),
      classifyScene(image).catch(function () { return []; })
    ]).then(function (triple) {
      return { text: triple[0], expression: triple[1], labels: triple[2] };
    });
  }

  function classifyScene(image) {
    if (!sceneReady) {
      sceneReady = import("https://cdn.jsdelivr.net/npm/@xenova/transformers@2.17.2").then(function (transformers) {
        transformers.env.allowLocalModels = false;
        return transformers.pipeline("image-classification", "Xenova/mobilenet_v2_1.0_224");
      });
    }
    return sceneReady.then(function (classifier) {
      return classifier(image, { topk: 5 });
    }).then(function (rows) {
      return (rows || []).filter(function (row) {
        return row && row.score >= 0.05 && row.label;
      }).map(function (row) {
        return row.label;
      });
    });
  }

  function readPhotoText(image) {
    if (!window.Tesseract) return Promise.resolve("");
    if (!ocrWorkerPromise) {
      ocrWorkerPromise = Tesseract.createWorker("kor+eng").then(function (worker) {
        return worker.setParameters({ tessedit_pageseg_mode: "7" }).then(function () {
          return worker;
        });
      });
    }
    return ocrWorkerPromise.then(function (worker) {
      return worker.recognize(prepareForOcr(image));
    }).then(function (result) {
      var data = result && result.data ? result.data : {};
      return cleanOcrText(data.text, data.confidence, data.words);
    });
  }

  function prepareForOcr(image) {
    var width = image.naturalWidth || image.width;
    var height = image.naturalHeight || image.height;
    if (!width || !height || width >= 1400) return image;
    var scale = 1400 / width;
    var canvas = document.createElement("canvas");
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    var context = canvas.getContext("2d");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas;
  }

  function cleanOcrText(text, confidence, words) {
    var particles = { 은: 1, 는: 1, 이: 1, 가: 1, 을: 1, 를: 1, 의: 1, 에: 1, 와: 1, 과: 1, 도: 1, 로: 1, 만: 1, 요: 1 };
    var source = text;
    if (words && words.length) {
      source = words.filter(function (word) {
        return word && typeof word.confidence === "number" && word.confidence >= 72;
      }).map(function (word) {
        return word.text;
      }).join(" ");
    } else if (typeof confidence === "number" && confidence < 72) {
      return "";
    }
    var tokens = String(source || "")
      .replace(/[^가-힣a-zA-Z0-9\s]/g, " ")
      .split(/\s+/)
      .filter(function (token) {
        if (/^[가-힣]+$/.test(token)) return !(token.length === 1 && particles[token]);
        return /^[a-zA-Z]{4,}$/.test(token);
      });
    if (!tokens.length) return "";
    return tokens.join(" ").slice(0, 40);
  }

  function readPhotoExpression(image) {
    if (!window.faceapi) return Promise.resolve(null);
    if (!faceReady) {
      var modelUrl = "https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.15/model";
      faceReady = Promise.all([
        faceapi.nets.tinyFaceDetector.loadFromUri(modelUrl),
        faceapi.nets.faceExpressionNet.loadFromUri(modelUrl)
      ]);
    }
    return faceReady.then(function () {
      var options = new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.4 });
      return faceapi.detectAllFaces(image, options).withFaceExpressions();
    }).then(function (faces) {
      if (!faces || !faces.length) return null;
      faces.sort(function (a, b) {
        return b.detection.box.width * b.detection.box.height - a.detection.box.width * a.detection.box.height;
      });
      var expressions = faces[0].expressions || {};
      var best = null;
      var bestScore = 0;
      Object.keys(expressions).forEach(function (name) {
        if (expressions[name] > bestScore) {
          bestScore = expressions[name];
          best = name;
        }
      });
      if (!best || bestScore < 0.4) return null;
      return best;
    });
  }

  function clearUploadedPreview() {
    if (state.previewUrl) URL.revokeObjectURL(state.previewUrl);
    state.previewUrl = "";
    preview.hidden = true;
    if (photoFrame) {
      photoFrame.style.width = "";
      photoFrame.style.height = "";
    }
    state.photoKeywords = "";
    if (photoKeywords) {
      photoKeywords.textContent = "";
      photoKeywords.hidden = true;
    }
    if (queryRow) queryRow.classList.remove("has-photo");
    previewImg.onload = null;
    previewImg.removeAttribute("src");
    fileInput.value = "";
  }

  function clearFinder() {
    analysisToken += 1;
    state.text = "";
    state.photoFile = null;
    state.image = null;
    state.sampleId = "";
    if (query) query.value = "";
    clearUploadedPreview();
    setStatus("", false);
  }

  window.clearFinder = clearFinder;

  function setPressed(root, selector, value, attr) {
    Array.prototype.forEach.call(root.querySelectorAll(selector), function (element) {
      element.classList.toggle("is-on", element.getAttribute(attr) === value);
    });
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, function (char) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char];
    });
  }

})();
