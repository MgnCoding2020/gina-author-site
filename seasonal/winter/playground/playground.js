/* Snow Playground: a pop-up where visitors build and dress a snowman.
   Loaded on demand by seasonal.js (with playground.css and items.js) the
   first time someone presses "Build a Snowman".

   The board starts empty. The Snowman tab adds the ready-made snowman or
   the three snowballs (each lands where that part of a snowman goes, and
   can be dragged anywhere). Other tabs put one choice each on its spot
   (hat on the head, scarf at the neck); stickers can be added many times.
   Every piece can be dragged or moved with the arrow keys, and snowballs
   and stickers dragged off the picture are taken away. "Save picture"
   draws the board onto a canvas and downloads a PNG; nothing leaves the
   visitor's browser.

   Pieces are positioned on the 1086x1848 drawing template (see
   seasonal/scripts/build-playground.py) and placed on the board in
   percentages, so the board can be any size. */
(function () {
  var DATA = window.SNOW_PLAYGROUND_ITEMS;
  if (!DATA) return;

  var BW = DATA.board.w;
  var BH = DATA.board.h;
  var GROUND_Y = BH - 60; // where standing stickers' feet go
  var NUDGE = 20;
  var MAX_ADDED = 16; // snowballs + stickers on the board at once
  var base = "";

  var byId = {};
  DATA.items.forEach(function (item) {
    byId[item.id] = item;
  });
  var cats = {};
  DATA.categories.forEach(function (c) {
    cats[c.id] = c;
  });
  var bgById = {};
  DATA.backgrounds.forEach(function (b) {
    bgById[b.id] = b;
  });

  function itemsIn(cat) {
    return DATA.items.filter(function (i) {
      return i.cat === cat;
    });
  }

  function isMulti(cat) {
    return !!(cats[cat] && cats[cat].multi);
  }

  // --- State -------------------------------------------------------------

  // choice: one item id per single-choice category; offset: how far each of
  // those has been dragged; added: snowballs and stickers on the board.
  var state;
  var addSeq = 0;

  function freshState() {
    return { choice: {}, offset: {}, added: [], bg: DATA.backgrounds[0].id };
  }

  // --- DOM ---------------------------------------------------------------

  var root, board, groundEl, starsEl, tabsEl, trayEl, statusEl, removeBtn;
  var layers = {};
  var lastFocused = null;
  var opener = null; // the button that opened us; focus goes back there
  var activeTab = null;
  var selected = null; // { cat } for a single-choice piece, or { uid } for an added one

  function el(tag, cls, attrs) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        e.setAttribute(k, attrs[k]);
      });
    }
    return e;
  }

  function pct(v, of) {
    return (v / of) * 100 + "%";
  }

  function build() {
    root = el("div", "snowpg", {
      role: "dialog",
      "aria-modal": "true",
      "aria-labelledby": "snowpg-title",
      "aria-hidden": "true"
    });
    var backdrop = el("div", "snowpg-backdrop");
    backdrop.addEventListener("click", close);
    root.appendChild(backdrop);

    var panel = el("div", "snowpg-panel");
    root.appendChild(panel);

    var header = el("div", "snowpg-header");
    var title = el("h2", "snowpg-title", { id: "snowpg-title" });
    title.textContent = "Build a Snowman";
    var closeBtn = el("button", "snowpg-close", { type: "button", "aria-label": "Close the snow playground" });
    closeBtn.textContent = "×";
    closeBtn.addEventListener("click", close);
    header.appendChild(title);
    header.appendChild(closeBtn);
    panel.appendChild(header);

    var main = el("div", "snowpg-main");
    panel.appendChild(main);

    var stageWrap = el("div", "snowpg-stage");
    main.appendChild(stageWrap);
    board = el("div", "snowpg-board", { role: "group", "aria-label": "Your snowman. Drag a piece, or focus it and use the arrow keys, to move it." });
    stageWrap.appendChild(board);
    starsEl = el("div", "snowpg-stars");
    groundEl = el("div", "snowpg-ground");
    board.appendChild(starsEl);
    board.appendChild(groundEl);

    // Layers back to front. The "behind" layer (the back of a scarf, for
    // instance) sits just behind the snowman so his head hides it.
    DATA.categories.forEach(function (c) {
      if (c.id === "snowman") addLayer("behind");
      addLayer(c.id);
    });

    var side = el("div", "snowpg-side");
    main.appendChild(side);
    tabsEl = el("div", "snowpg-tabs", { role: "tablist", "aria-label": "Choose what to add" });
    side.appendChild(tabsEl);
    trayEl = el("div", "snowpg-tray", { role: "tabpanel", id: "snowpg-tray" });
    side.appendChild(trayEl);

    var hint = el("p", "snowpg-hint");
    hint.textContent =
      "Start with a snowman: add the ready-made one, or stack the three snowballs yourself. Tap a picture to add it and drag pieces to move them. Drag a snowball or sticker off the picture to take it away.";
    side.appendChild(hint);

    var actions = el("div", "snowpg-actions");
    actions.appendChild(actionButton("Surprise me!", "btn btn-primary btn-small", surprise));
    actions.appendChild(actionButton("Start over", "btn btn-ghost btn-small", startOver));
    actions.appendChild(actionButton("Save picture", "btn btn-ghost btn-small", savePicture));
    removeBtn = actionButton("Take it away", "btn btn-ghost btn-small snowpg-remove", removeSelected);
    removeBtn.hidden = true;
    actions.appendChild(removeBtn);
    side.appendChild(actions);

    statusEl = el("p", "snowpg-status", { "aria-live": "polite" });
    side.appendChild(statusEl);

    buildTabs();
    // Know each added piece's shape up front so standing stickers land
    // feet-first on the ground the very first time they're added.
    DATA.items.forEach(function (item) {
      if (!isMulti(item.cat)) return;
      var probe = new Image();
      probe.onload = function () {
        aspects[item.id] = probe.naturalHeight / probe.naturalWidth;
      };
      probe.src = base + item.src;
    });
    board.addEventListener("pointerdown", onPointerDown);
    board.addEventListener("focusin", function (e) {
      if (e.target.classList.contains("snowpg-piece")) selectPiece(e.target);
    });
    root.addEventListener("keydown", onKeyDown);
    document.body.appendChild(root);
  }

  function addLayer(id) {
    var layer = el("div", "snowpg-layer");
    layer.dataset.layer = id;
    board.appendChild(layer);
    layers[id] = layer;
  }

  function actionButton(label, cls, fn) {
    var b = el("button", cls, { type: "button" });
    b.textContent = label;
    b.addEventListener("click", fn);
    return b;
  }

  function partImg(src, x, y, w) {
    var img = el("img", "snowpg-part", { alt: "", draggable: "false" });
    img.src = base + src;
    img.style.left = pct(x, BW);
    img.style.top = pct(y, BH);
    img.style.width = pct(w, BW);
    return img;
  }

  // --- Tabs and tray -----------------------------------------------------

  var tabs = [];

  function buildTabs() {
    var list = DATA.tabs
      .filter(function (id) {
        return itemsIn(id).length;
      })
      .map(function (id) {
        return { id: id, label: cats[id].label };
      });
    list.push({ id: "scene", label: "Scenes" });
    list.forEach(function (t) {
      var b = el("button", "snowpg-tab", { type: "button", role: "tab", "aria-controls": "snowpg-tray", id: "snowpg-tab-" + t.id });
      b.textContent = t.label;
      b.addEventListener("click", function () {
        showTab(t.id);
      });
      tabsEl.appendChild(b);
      tabs.push({ id: t.id, btn: b });
    });
    activeTab = tabs[0].id;
    // Arrow keys move between tabs, like a standard tab list.
    tabsEl.addEventListener("keydown", function (e) {
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
      var i = tabs.findIndex(function (t) {
        return t.id === activeTab;
      });
      i = (i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length;
      showTab(tabs[i].id);
      tabs[i].btn.focus();
      e.preventDefault();
    });
  }

  function showTab(id) {
    activeTab = id;
    tabs.forEach(function (t) {
      var on = t.id === id;
      t.btn.setAttribute("aria-selected", on ? "true" : "false");
      t.btn.tabIndex = on ? 0 : -1;
    });
    trayEl.setAttribute("aria-labelledby", "snowpg-tab-" + id);
    renderTray();
  }

  function tile(label, pressed, onPick) {
    var b = el("button", "snowpg-tile", { type: "button" });
    if (pressed !== null) b.setAttribute("aria-pressed", pressed ? "true" : "false");
    b.setAttribute("aria-label", label);
    b.title = label;
    b.addEventListener("click", onPick);
    return b;
  }

  function renderTray() {
    trayEl.innerHTML = "";
    if (activeTab === "scene") {
      DATA.backgrounds.forEach(function (bg) {
        var b = tile(bg.label, state.bg === bg.id, function () {
          state.bg = bg.id;
          render();
          renderTray();
          announce(bg.label + " scene");
        });
        var sw = el("span", "snowpg-swatch");
        paintBackground(sw, bg);
        b.appendChild(sw);
        trayEl.appendChild(b);
      });
      return;
    }
    var cat = activeTab;
    var multi = isMulti(cat);
    if (!multi) {
      var none = tile("No " + cats[cat].label.toLowerCase(), !state.choice[cat], function () {
        choose(cat, null);
      });
      none.appendChild(el("span", "snowpg-none")).textContent = "None";
      trayEl.appendChild(none);
    }
    itemsIn(cat).forEach(function (item) {
      var b = tile(item.label, multi ? null : state.choice[cat] === item.id, function () {
        if (multi) addPiece(item);
        else choose(cat, item.id);
      });
      var thumb = el("img", "snowpg-thumb", { alt: "" });
      thumb.src = base + (item.parts ? frontPart(item).src : item.src);
      // Show the snowballs at their real sizes relative to each other, so
      // big, middle and head are easy to tell apart.
      if (cat === "snowman" && item.id !== "snowman-ready-made") thumb.style.width = Math.round((item.w / snowballMax()) * 100) + "%";
      b.appendChild(thumb);
      trayEl.appendChild(b);
    });
  }

  function snowballMax() {
    return Math.max.apply(
      null,
      itemsIn("snowman").map(function (i) {
        return i.id === "snowman-ready-made" ? 0 : i.w;
      })
    );
  }

  function frontPart(item) {
    for (var i = 0; i < item.parts.length; i++) if (!item.parts[i].behind) return item.parts[i];
    return item.parts[0];
  }

  // --- Choosing ----------------------------------------------------------

  function choose(cat, id) {
    state.choice[cat] = id;
    state.offset[cat] = { x: 0, y: 0 };
    selected = id ? { cat: cat } : null;
    render();
    renderTray();
    announce(id ? byId[id].label + " added" : cats[cat].label + " taken off");
  }

  // Height-to-width ratio of each added piece's image (filled in by build()).
  var aspects = {};

  function addPiece(item, quiet) {
    if (state.added.length >= MAX_ADDED) {
      announce("That's a lot! Drag something off the picture to make room.");
      return;
    }
    var w = item.w;
    var x, y;
    if (item.x !== undefined) {
      // Snowballs and the ready-made snowman land on their spot; a second
      // copy of one that's still sitting there goes a little to the side.
      x = item.x;
      y = item.y;
      var taken = state.added.some(function (a) {
        return a.id === item.id && Math.abs(a.x - x) < 1 && Math.abs(a.y - y) < 1;
      });
      if (taken) x += w * 0.35;
    } else {
      var h = w * (aspects[item.id] || 1);
      var standing = w >= 400; // characters stand on the ground; small things go anywhere
      x = standing ? (Math.random() < 0.5 ? -w * 0.15 : BW - w * 0.85) : 80 + Math.random() * (BW - 160 - w);
      y = standing ? GROUND_Y - h : 120 + Math.random() * (BH * 0.45);
    }
    var a = { uid: ++addSeq, id: item.id, x: x, y: y, w: w };
    state.added.push(a);
    selected = { uid: a.uid };
    if (!quiet) {
      render();
      announce(item.label + " added");
    }
  }

  function removeSelected() {
    if (selected && selected.uid) removeAdded(selected.uid);
  }

  function removeAdded(uid) {
    state.added = state.added.filter(function (a) {
      return a.uid !== uid;
    });
    selected = null;
    render();
    announce("Taken away");
  }

  function startOver() {
    state = freshState();
    selected = null;
    render();
    renderTray();
    announce("A fresh, empty playground");
  }

  function pick(list) {
    return list[Math.floor(Math.random() * list.length)];
  }

  function surprise() {
    state = freshState();
    // Half the time the ready-made snowman, otherwise the three snowballs.
    var readyMade = byId["snowman-ready-made"];
    var balls = itemsIn("snowman").filter(function (i) {
      return i !== readyMade;
    });
    if (readyMade && (Math.random() < 0.5 || !balls.length)) addPiece(readyMade, true);
    else
      balls.forEach(function (b) {
        addPiece(b, true);
      });
    DATA.categories.forEach(function (c) {
      var list = itemsIn(c.id);
      if (!list.length || c.multi) return;
      // Most things always get something; a few are a coin toss.
      var optional = c.id === "hair" || c.id === "outfit";
      if (!optional || Math.random() < 0.5) state.choice[c.id] = pick(list).id;
    });
    state.bg = pick(DATA.backgrounds).id;
    var stickers = itemsIn("sticker");
    var n = Math.floor(Math.random() * 3);
    for (var i = 0; i < n; i++) addPiece(pick(stickers), true);
    selected = null;
    render();
    renderTray();
    announce("Surprise! A brand-new snowman");
  }

  // --- Rendering ---------------------------------------------------------

  function paintBackground(target, bg) {
    if (bg.image) {
      target.style.background = "url(" + new URL(base + bg.image, document.baseURI).href + ") center / cover no-repeat";
    } else {
      target.style.background = "linear-gradient(to bottom, " + bg.sky[0] + ", " + bg.sky[1] + ")";
    }
  }

  function render() {
    var bg = bgById[state.bg];
    paintBackground(board, bg);
    groundEl.hidden = !!bg.image;
    groundEl.style.background = bg.ground || "#fff";
    starsEl.hidden = !bg.stars;

    Object.keys(layers).forEach(function (id) {
      layers[id].innerHTML = "";
    });
    state.added.forEach(function (a) {
      layers[byId[a.id].cat].appendChild(addedEl(a));
    });
    DATA.categories.forEach(function (c) {
      var id = state.choice[c.id];
      if (c.multi || !id) return;
      var item = byId[id];
      var off = state.offset[c.id] || { x: 0, y: 0 };
      // A piece with a "behind" part gets a second wrapper in the behind
      // layer; both move together.
      var wrappers = {};
      item.parts.forEach(function (p) {
        var where = p.behind ? "behind" : c.id;
        if (!wrappers[where]) {
          var piece = el("div", "snowpg-piece");
          piece.dataset.cat = c.id;
          piece.style.transform = "translate(" + pct(off.x, BW) + "," + pct(off.y, BH) + ")";
          if (selected && selected.cat === c.id) piece.classList.add("is-selected");
          if (where === c.id) {
            piece.tabIndex = 0;
            piece.setAttribute("role", "button");
            piece.setAttribute("aria-label", cats[c.id].label + ": " + item.label + ". Use the arrow keys to move it.");
          }
          layers[where].appendChild(piece);
          wrappers[where] = piece;
        }
        wrappers[where].appendChild(partImg(p.src, p.x, p.y, p.w));
      });
    });
    removeBtn.hidden = !(selected && selected.uid);
  }

  function addedEl(a) {
    var item = byId[a.id];
    var piece = el("div", "snowpg-piece snowpg-added", {
      tabindex: "0",
      role: "button",
      "aria-label": item.label + ". Use the arrow keys to move it, or Delete to take it away."
    });
    piece.dataset.uid = a.uid;
    piece.appendChild(partImg(item.src, a.x, a.y, a.w));
    if (selected && selected.uid === a.uid) piece.classList.add("is-selected");
    return piece;
  }

  function announce(msg) {
    statusEl.textContent = msg;
  }

  // --- Dragging ----------------------------------------------------------

  // Images are rectangles, but only their painted pixels should be
  // grabbable: tapping the face through the hat's transparent corner should
  // pick the face. Each image is sampled once into a small canvas.
  var alphaCache = {};
  function opaqueAt(img, clientX, clientY) {
    var r = img.getBoundingClientRect();
    if (!r.width || !img.naturalWidth) return false;
    var key = img.src;
    var data = alphaCache[key];
    if (!data) {
      var c = document.createElement("canvas");
      c.width = 96;
      c.height = Math.max(1, Math.round((96 * img.naturalHeight) / img.naturalWidth));
      var ctx = c.getContext("2d");
      try {
        ctx.drawImage(img, 0, 0, c.width, c.height);
        data = alphaCache[key] = { w: c.width, h: c.height, px: ctx.getImageData(0, 0, c.width, c.height).data };
      } catch (err) {
        return true;
      }
    }
    var x = Math.floor(((clientX - r.left) / r.width) * data.w);
    var y = Math.floor(((clientY - r.top) / r.height) * data.h);
    if (x < 0 || y < 0 || x >= data.w || y >= data.h) return false;
    return data.px[(y * data.w + x) * 4 + 3] > 40;
  }

  function pieceAt(clientX, clientY) {
    var hits = document.elementsFromPoint(clientX, clientY);
    for (var i = 0; i < hits.length; i++) {
      var h = hits[i];
      if (h.classList && h.classList.contains("snowpg-part") && opaqueAt(h, clientX, clientY)) return h.parentNode;
    }
    return null;
  }

  var drag = null;

  function onPointerDown(e) {
    var piece = pieceAt(e.clientX, e.clientY);
    if (!piece) {
      if (selected) {
        selected = null;
        render();
      }
      return;
    }
    e.preventDefault();
    selectPiece(piece);
    var r = board.getBoundingClientRect();
    drag = { startX: e.clientX, startY: e.clientY, unitX: BW / r.width, unitY: BH / r.height, board: r, start: currentPos() };
    board.setPointerCapture(e.pointerId);
    board.addEventListener("pointermove", onPointerMove);
    board.addEventListener("pointerup", onPointerUp);
    board.addEventListener("pointercancel", onPointerUp);
  }

  function selectedPieces() {
    if (!selected) return [];
    var sel = selected.uid ? '.snowpg-piece[data-uid="' + selected.uid + '"]' : '.snowpg-piece[data-cat="' + selected.cat + '"]';
    return [].slice.call(board.querySelectorAll(sel));
  }

  function selectPiece(piece) {
    selected = piece.dataset.uid ? { uid: +piece.dataset.uid } : { cat: piece.dataset.cat };
    [].forEach.call(board.querySelectorAll(".snowpg-piece.is-selected"), function (p) {
      p.classList.remove("is-selected");
    });
    selectedPieces().forEach(function (p) {
      p.classList.add("is-selected");
    });
    removeBtn.hidden = !selected.uid;
  }

  function selectedAdded() {
    if (!selected || !selected.uid) return null;
    for (var i = 0; i < state.added.length; i++) if (state.added[i].uid === selected.uid) return state.added[i];
    return null;
  }

  function currentPos() {
    var a = selectedAdded();
    if (a) return { x: a.x, y: a.y };
    var off = state.offset[selected.cat] || { x: 0, y: 0 };
    return { x: off.x, y: off.y };
  }

  function moveSelectedTo(x, y) {
    var a = selectedAdded();
    if (a) {
      a.x = x;
      a.y = y;
      selectedPieces().forEach(function (piece) {
        var img = piece.querySelector("img");
        img.style.left = pct(x, BW);
        img.style.top = pct(y, BH);
      });
    } else if (selected) {
      state.offset[selected.cat] = { x: x, y: y };
      selectedPieces().forEach(function (piece) {
        piece.style.transform = "translate(" + pct(x, BW) + "," + pct(y, BH) + ")";
      });
    }
  }

  function onPointerMove(e) {
    if (!drag) return;
    moveSelectedTo(drag.start.x + (e.clientX - drag.startX) * drag.unitX, drag.start.y + (e.clientY - drag.startY) * drag.unitY);
  }

  function onPointerUp(e) {
    board.removeEventListener("pointermove", onPointerMove);
    board.removeEventListener("pointerup", onPointerUp);
    board.removeEventListener("pointercancel", onPointerUp);
    if (!drag) return;
    var r = drag.board;
    var a = selectedAdded();
    // A snowball or sticker dropped off the picture is taken away.
    if (a && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) removeAdded(a.uid);
    drag = null;
  }

  function onKeyDown(e) {
    if (e.key === "Escape") {
      close();
      return;
    }
    if (e.key === "Tab") {
      trapFocus(e);
      return;
    }
    var piece = e.target.closest && e.target.closest(".snowpg-piece");
    if (!piece) return;
    if (piece.dataset.uid && (e.key === "Delete" || e.key === "Backspace")) {
      removeAdded(+piece.dataset.uid);
      tabs[0].btn.focus();
      e.preventDefault();
      return;
    }
    var step = e.shiftKey ? NUDGE * 3 : NUDGE;
    var d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (!d) return;
    e.preventDefault();
    selectPiece(piece);
    var pos = currentPos();
    moveSelectedTo(pos.x + d[0], pos.y + d[1]);
  }

  // --- Save picture ------------------------------------------------------

  function savePicture() {
    var scale = 0.5;
    var w = Math.round(BW * scale);
    var h = Math.round(BH * scale);
    var c = document.createElement("canvas");
    c.width = w;
    c.height = h + 56;
    var ctx = c.getContext("2d");
    var bg = bgById[state.bg];

    function drawBackground(done) {
      if (bg.image) {
        var img = new Image();
        img.onload = function () {
          var s = Math.max(w / img.naturalWidth, h / img.naturalHeight);
          ctx.drawImage(img, (w - img.naturalWidth * s) / 2, (h - img.naturalHeight * s) / 2, img.naturalWidth * s, img.naturalHeight * s);
          done();
        };
        img.onerror = done;
        img.src = base + bg.image;
        return;
      }
      var g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, bg.sky[0]);
      g.addColorStop(1, bg.sky[1]);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      if (bg.stars) {
        ctx.fillStyle = "rgba(255,255,255,0.85)";
        for (var i = 0; i < 60; i++) {
          ctx.beginPath();
          ctx.arc((((i * 97) % 100) / 100) * w, (((i * 61) % 55) / 100) * h, 1 + (i % 3) * 0.6, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.fillStyle = bg.ground || "#fff";
      ctx.beginPath();
      ctx.ellipse(w / 2, h, w * 0.75, h * 0.11, 0, Math.PI, 0);
      ctx.fill();
      done();
    }

    // Paint every visible piece in board order, straight from the images
    // already on screen (same-origin, so the canvas stays exportable).
    function drawPieces() {
      var r = board.getBoundingClientRect();
      var sx = w / r.width;
      [].forEach.call(board.querySelectorAll(".snowpg-part"), function (img) {
        if (!img.naturalWidth) return;
        var box = img.getBoundingClientRect();
        try {
          ctx.drawImage(img, (box.left - r.left) * sx, (box.top - r.top) * sx, box.width * sx, box.height * sx);
        } catch (err) {
          /* an image that can't be drawn is skipped rather than failing the save */
        }
      });
      ctx.fillStyle = "#fbf6ec";
      ctx.fillRect(0, h, w, 56);
      ctx.fillStyle = "#4d3018";
      ctx.textAlign = "center";
      ctx.font = "600 18px Fraunces, Georgia, serif";
      ctx.fillText("My snowman", w / 2, h + 24);
      ctx.font = "13px Nunito, sans-serif";
      ctx.fillStyle = "#6b6359";
      ctx.fillText("Built in the Snow Playground · littlesaporitopress.com", w / 2, h + 44);
      c.toBlob(function (blob) {
        if (!blob) {
          announce("Sorry, that picture couldn't be saved.");
          return;
        }
        var url = URL.createObjectURL(blob);
        var a = document.createElement("a");
        a.href = url;
        a.download = "my-snowman.png";
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function () {
          URL.revokeObjectURL(url);
        }, 4000);
        announce("Picture saved");
      }, "image/png");
    }

    drawBackground(drawPieces);
  }

  // --- Open / close ------------------------------------------------------

  function focusables() {
    return [].filter.call(root.querySelectorAll('button:not([hidden]), [tabindex="0"]'), function (n) {
      return n.offsetParent !== null;
    });
  }

  function trapFocus(e) {
    var f = focusables();
    if (!f.length) return;
    if (e.shiftKey && document.activeElement === f[0]) {
      e.preventDefault();
      f[f.length - 1].focus();
    } else if (!e.shiftKey && document.activeElement === f[f.length - 1]) {
      e.preventDefault();
      f[0].focus();
    }
  }

  function open() {
    if (!root) {
      state = freshState();
      build();
      showTab(activeTab);
      render();
    }
    lastFocused = document.activeElement;
    root.classList.add("is-open");
    root.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
    root.querySelector(".snowpg-close").focus();
  }

  function close() {
    root.classList.remove("is-open");
    root.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "";
    var back = opener || lastFocused;
    if (back && back.focus) back.focus();
  }

  window.SnowPlayground = {
    open: function (opts) {
      base = (opts && opts.base) || base;
      opener = (opts && opts.opener) || null;
      open();
    }
  };
})();
