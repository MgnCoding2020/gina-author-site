/* Snow Playground: a pop-up where visitors build and dress snowmen.
   Loaded on demand by seasonal.js (with playground.css and items.js) the
   first time someone presses "Build a Snowman".

   The board starts empty. The Snowman tab adds the ready-made snowman or
   the three snowballs, up to 2 of each, so two snowmen can stand side by
   side. Every other tab (hats, scarves, arms...) holds up to 2 pieces, one
   per snowman: a new pick goes to the snowman that doesn't have one yet,
   and with a single snowman it simply swaps. Selecting a piece on the
   picture and then picking a new one swaps that piece. Stickers can be
   added many times.

   Worn pieces are fitted to the snowman that's really there: its top ball
   is the head and the ball under it the body, wherever they stand and
   whatever their size (a two-ball snowman works too).

   To feel smooth: pointing at a tray tile previews it on the snowman;
   pieces pop, roll or drop in; swaps cross-fade; a worn piece let go near
   its spot slides home; a fully dressed snowman sparkles. A selected piece
   gets a frame with + / - / x buttons. Undo takes back the last change.
   Everything can be dragged or moved with the arrow keys, and anything
   dragged off the picture is taken away. "Save picture" draws the board
   onto a canvas and downloads a PNG; nothing leaves the visitor's browser.

   Pieces are positioned in board units (see seasonal/scripts/
   build-playground.py) and placed in percentages, so the board can be any
   size; fitBoard() keeps it at its exact shape. */
(function () {
  var DATA = window.SNOW_PLAYGROUND_ITEMS;
  if (!DATA) return;

  var BW = DATA.board.w;
  var BH = DATA.board.h;
  var GROUND_Y = BH - 60; // where standing stickers' feet go
  var NUDGE = 20;
  var MAX_FREE = 16; // snowballs + stickers on the board at once
  var PER_SNOWMAN_LIMIT = 2; // of each snowman piece, and of each accessory tab
  var SECOND_SNOWMAN_SHIFT = 700; // how far beside the first the second snowman lands
  var SIZE_STEP = 1.12; // + / -
  var MIN_SIZE = 0.5; // of a piece's usual size
  var MAX_SIZE = 1.8;
  var ANCHORS = DATA.anchors; // the template's head and body balls: [x, y, width]
  // Arms fitted to a big body ball (a two-ball snowman) would grow too long.
  var FIT_MAX = { arms: 1.15 };
  var SNAP_DISTANCE = 90; // a worn piece let go this close to its spot slides home
  var HISTORY_LIMIT = 40;
  var FLAKES = 18; // falling snow over the picture (not saved)
  // A snowman wearing all of these (any one of the head pieces) sparkles.
  var DRESSED = ["face", "nose", "scarf", "arms", "buttons"];
  var HEADWEAR = ["hat", "headwear", "hair"];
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

  // "Free" pieces (snowman parts, stickers) are single images placed
  // anywhere; "worn" pieces (hats, arms...) are fitted to a snowman and are
  // moved as a whole, so they're stored as an offset from their fitted spot.
  function isWorn(item) {
    return !!item.parts;
  }

  // --- State -------------------------------------------------------------

  // added: every piece on the board, back to front within its layer.
  //   free: { uid, id, x, y, w }
  //   worn: { uid, id, dx, dy, s, hx, hy }  moved dx/dy and scaled s about
  //         its anchor ball; hx/hy is where it was fitted (its "home")
  var state;
  var addSeq = 0;

  function freshState() {
    return { added: [], bg: DATA.backgrounds[0].id };
  }

  function piecesIn(cat) {
    return state.added.filter(function (a) {
      return byId[a.id].cat === cat;
    });
  }

  function find(uid) {
    for (var i = 0; i < state.added.length; i++) if (state.added[i].uid === uid) return state.added[i];
    return null;
  }

  // Every ball on the board ([x, y, width] of its center), from the
  // snowballs and the ready-made snowmen, at their current place and size.
  function balls() {
    var list = [];
    state.added.forEach(function (a) {
      var item = byId[a.id];
      if (item.cat !== "snowman") return;
      var k = a.w / item.w;
      item.balls.forEach(function (b) {
        list.push([a.x + b[0] * k, a.y + b[1] * k, b[2] * k, a.uid]);
      });
    });
    return list;
  }

  // Balls stacked over one another make a snowman. Each one, left to right:
  // { x, d (widest ball), head, body } where head is the top ball and body
  // the next one clearly below it (or the head again, for a lone ball).
  function snowmen() {
    var groups = [];
    balls()
      .sort(function (p, q) {
        return p[0] - q[0];
      })
      .forEach(function (b) {
        var g = groups[groups.length - 1];
        if (g && Math.abs(g.x - b[0]) < Math.max(g.d, b[2]) / 2) {
          g.balls.push(b);
          g.x = (g.x * (g.balls.length - 1) + b[0]) / g.balls.length;
          g.d = Math.max(g.d, b[2]);
        } else groups.push({ x: b[0], d: b[2], balls: [b] });
      });
    groups.forEach(function (g) {
      g.balls.sort(function (p, q) {
        return p[1] - q[1];
      });
      g.head = g.balls[0];
      g.body =
        g.balls.filter(function (b) {
          return b[1] > g.head[1] + g.head[2] / 3;
        })[0] || g.head;
    });
    return groups;
  }

  // Where a worn piece's anchor ball is now, so which snowman it's on.
  function wornAt(a) {
    return ANCHORS[cats[byId[a.id].cat].anchor][0] + a.dx;
  }

  function wears(snowman, a) {
    return Math.abs(wornAt(a) - snowman.x) < snowman.d / 2;
  }

  // Moves and scales a piece from the template's ball onto this snowman's.
  function fitTo(snowman, cat) {
    var from = ANCHORS[cats[cat].anchor];
    var to = snowman[cats[cat].anchor];
    return { dx: to[0] - from[0], dy: to[1] - from[1], s: clamp(to[2] / from[2], MIN_SIZE, FIT_MAX[cat] || MAX_SIZE) };
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  // --- Undo --------------------------------------------------------------

  var history = [];
  var lastTag = null; // repeated nudges or resizes of one piece undo together
  var lastTagAt = 0;

  function remember(tag) {
    var now = Date.now();
    if (tag && tag === lastTag && now - lastTagAt < 1500) {
      lastTagAt = now;
      return;
    }
    lastTag = tag || null;
    lastTagAt = now;
    history.push(snapshot());
    if (history.length > HISTORY_LIMIT) history.shift();
    updateUndo();
  }

  function snapshot() {
    return JSON.stringify({ added: state.added, bg: state.bg });
  }

  function undo() {
    if (!history.length) return;
    var prev = JSON.parse(history.pop());
    state.added = prev.added;
    state.bg = prev.bg;
    lastTag = null;
    selected = null;
    render();
    renderTray();
    updateUndo();
    announce("Undone");
  }

  function updateUndo() {
    if (undoBtn) undoBtn.disabled = !history.length;
  }

  // --- DOM ---------------------------------------------------------------

  var root, board, groundEl, starsEl, tabsEl, trayEl, statusEl, undoBtn, frameEl, toolsEl, fxLayer;
  var layers = {};
  var lastFocused = null;
  var opener = null; // the button that opened us; focus goes back there
  var activeTab = null;
  var selected = null; // uid of the selected piece
  // True when the visitor chose that piece by tapping or focusing it on the
  // picture. Only then does picking from the tray swap it; a piece that was
  // just added is selected too, but the next pick should dress the other
  // snowman, not replace it.
  var pickedOnBoard = false;
  // Entrance effects for the next render: uid -> { kind, delay (ms) }.
  var effects = {};
  var swappedOut = null; // uid whose old look fades out on the next render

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
    board = el("div", "snowpg-board", { role: "group", "aria-label": "Your snowmen. Drag a piece, or focus it and use the arrow keys, to move it." });
    stageWrap.appendChild(board);
    starsEl = el("div", "snowpg-stars");
    groundEl = el("div", "snowpg-ground");
    board.appendChild(starsEl);
    board.appendChild(groundEl);

    // Layers back to front. The "behind" layer (the back of a scarf, for
    // instance) sits just behind the snowmen so their heads hide it.
    DATA.categories.forEach(function (c) {
      if (c.id === "snowman") addLayer("behind");
      addLayer(c.id);
    });
    board.appendChild(snowfall());
    fxLayer = el("div", "snowpg-fx", { "aria-hidden": "true" });
    board.appendChild(fxLayer);
    buildTools();

    var side = el("div", "snowpg-side");
    main.appendChild(side);
    tabsEl = el("div", "snowpg-tabs", { role: "tablist", "aria-label": "Choose what to add" });
    side.appendChild(tabsEl);
    trayEl = el("div", "snowpg-tray", { role: "tabpanel", id: "snowpg-tray" });
    side.appendChild(trayEl);

    var hint = el("p", "snowpg-hint");
    hint.textContent =
      "Add a snowman (or two!), then dress them: each tab holds one piece per snowman. Tap a piece on the picture to resize it, take it away, or swap it for the next one you pick. Drag anything off the picture to take it away.";
    side.appendChild(hint);

    var actions = el("div", "snowpg-actions");
    actions.appendChild(actionButton("Surprise me!", "btn btn-primary btn-small", surprise));
    undoBtn = actionButton("Undo", "btn btn-ghost btn-small", undo);
    actions.appendChild(undoBtn);
    actions.appendChild(actionButton("Start over", "btn btn-ghost btn-small", startOver));
    actions.appendChild(actionButton("Save picture", "btn btn-ghost btn-small", savePicture));
    side.appendChild(actions);
    updateUndo();

    statusEl = el("p", "snowpg-status", { "aria-live": "polite" });
    side.appendChild(statusEl);

    // Keep the board at its exact shape, as large as its space allows.
    // Pieces are placed in percentages, so a stretched board would pull
    // them off the snowman.
    if (window.ResizeObserver) new ResizeObserver(fitBoard).observe(stageWrap);
    else window.addEventListener("resize", fitBoard);

    buildTabs();
    // Know each free piece's shape up front so standing stickers land
    // feet-first on the ground the very first time they're added.
    DATA.items.forEach(function (item) {
      if (isWorn(item)) return;
      var probe = new Image();
      probe.onload = function () {
        aspects[item.id] = probe.naturalHeight / probe.naturalWidth;
      };
      probe.src = base + item.src;
    });
    board.addEventListener("pointerdown", onPointerDown);
    board.addEventListener("focusin", function (e) {
      if (e.target.classList.contains("snowpg-piece")) selectPiece(+e.target.dataset.uid);
    });
    root.addEventListener("keydown", onKeyDown);
    document.body.appendChild(root);
  }

  function fitBoard() {
    var stage = board.parentNode;
    var cs = getComputedStyle(stage);
    var sw = stage.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    var sh = stage.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    if (sw <= 0 || sh <= 0) return;
    var w = Math.min(sw, (sh * BW) / BH);
    board.style.width = Math.floor(w) + "px";
    board.style.height = Math.floor((w * BH) / BW) + "px";
    placeTools();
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

  // Gentle falling snow over the picture. Each flake is a full-board column
  // that slides down, so the motion is a plain transform. Hidden for
  // reduced motion (playground.css) and never part of a saved picture.
  function snowfall() {
    var wrap = el("div", "snowpg-snow", { "aria-hidden": "true" });
    for (var i = 0; i < FLAKES; i++) {
      var f = el("span", "snowpg-flake");
      var size = 3 + ((i * 7) % 5);
      f.style.setProperty("--x", ((i * 37 + 11) % 97) + "%");
      f.style.setProperty("--size", size + "px");
      f.style.setProperty("--drift", (i % 2 ? 1 : -1) * (10 + ((i * 13) % 25)) + "px");
      f.style.animationDuration = 9 + ((i * 5) % 8) + "s";
      f.style.animationDelay = -((i * 1.7) % 14) + "s";
      wrap.appendChild(f);
    }
    return wrap;
  }

  // --- Selection frame and its + / - / x buttons -------------------------

  function buildTools() {
    frameEl = el("div", "snowpg-frame", { "aria-hidden": "true" });
    frameEl.hidden = true;
    board.appendChild(frameEl);
    toolsEl = el("div", "snowpg-tools", { role: "toolbar", "aria-label": "Selected piece" });
    toolsEl.hidden = true;
    [
      ["+", "Make it bigger", "", function () {
        resizeSelected(SIZE_STEP);
      }],
      ["−", "Make it smaller", "", function () {
        resizeSelected(1 / SIZE_STEP);
      }],
      ["×", "Take it away", "is-remove", removeSelected]
    ].forEach(function (t) {
      var b = el("button", t[2], { type: "button", "aria-label": t[1], title: t[1] });
      b.textContent = t[0];
      b.addEventListener("click", t[3]);
      toolsEl.appendChild(b);
    });
    board.appendChild(toolsEl);
  }

  // The selected piece's box in board units, from its numbers rather than
  // the screen, so a piece still popping in doesn't shrink the frame.
  function pieceBox(a) {
    var item = byId[a.id];
    if (!isWorn(item)) return { x: a.x, y: a.y, w: a.w, h: a.w * (aspects[item.id] || 1) };
    var o = ANCHORS[cats[item.cat].anchor];
    var s = a.s || 1;
    var box = null;
    item.parts.forEach(function (p) {
      if (p.behind) return;
      var x = o[0] + s * (p.x - o[0]) + a.dx;
      var y = o[1] + s * (p.y - o[1]) + a.dy;
      var r = { x: x, y: y, x2: x + p.w * s, y2: y + p.h * s };
      if (!box) box = r;
      else box = { x: Math.min(box.x, r.x), y: Math.min(box.y, r.y), x2: Math.max(box.x2, r.x2), y2: Math.max(box.y2, r.y2) };
    });
    return { x: box.x, y: box.y, w: box.x2 - box.x, h: box.y2 - box.y };
  }

  // Shown only for a piece tapped on the picture, not one just added from
  // the tray, so the buttons don't pop up over the snowman after every pick.
  function placeTools() {
    var a = selected && pickedOnBoard && find(selected);
    if (!frameEl) return;
    frameEl.hidden = toolsEl.hidden = !a;
    if (!a) return;
    var k = board.clientWidth / BW;
    var bw = board.clientWidth;
    var bh = board.clientHeight;
    var b = pieceBox(a);
    var pad = 6;
    var left = Math.max(2, b.x * k - pad);
    var top = Math.max(2, b.y * k - pad);
    var right = Math.min(bw - 2, (b.x + b.w) * k + pad);
    var bottom = Math.min(bh - 2, (b.y + b.h) * k + pad);
    frameEl.style.left = left + "px";
    frameEl.style.top = top + "px";
    frameEl.style.width = Math.max(0, right - left) + "px";
    frameEl.style.height = Math.max(0, bottom - top) + "px";
    // Buttons centered above the frame; below it if there's no room above,
    // and inside the top edge if there's no room either way.
    var tw = toolsEl.offsetWidth;
    var th = toolsEl.offsetHeight;
    var tx = clamp((left + right) / 2 - tw / 2, 4, bw - tw - 4);
    var ty = top - th - 8;
    if (ty < 4) ty = bottom + 8;
    if (ty + th > bh - 4) ty = Math.max(4, top + 8);
    toolsEl.style.left = tx + "px";
    toolsEl.style.top = ty + "px";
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
      b.appendChild(tabIcon(t.id));
      b.appendChild(document.createTextNode(t.label));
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

  // A small picture for each tab (its first item), so young visitors can
  // find things without reading.
  function tabIcon(id) {
    if (id === "scene") {
      var sw = el("span", "snowpg-tab-icon snowpg-tab-swatch", { "aria-hidden": "true" });
      paintBackground(sw, DATA.backgrounds[DATA.backgrounds.length - 1]);
      return sw;
    }
    var item = itemsIn(id)[0];
    var img = el("img", "snowpg-tab-icon", { alt: "" });
    img.src = base + (isWorn(item) ? frontPart(item).src : item.src);
    return img;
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
    b.addEventListener("click", function () {
      clearPreview();
      onPick();
    });
    return b;
  }

  // The item just picked doesn't preview again until the pointer moves to
  // another tile (a faint second copy looks like it was added twice).
  var justPicked = null;

  function renderTray() {
    clearPreview();
    // Redrawing replaces the tiles; keep keyboard focus on the same one.
    var focusAt = [].indexOf.call(trayEl.children, document.activeElement);
    trayEl.innerHTML = "";
    fillTray();
    if (focusAt >= 0 && trayEl.children[focusAt]) trayEl.children[focusAt].focus();
  }

  function fillTray() {
    if (activeTab === "scene") {
      DATA.backgrounds.forEach(function (bg) {
        var b = tile(bg.label, state.bg === bg.id, function () {
          if (state.bg !== bg.id) remember();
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
    itemsIn(cat).forEach(function (item) {
      var worn = isWorn(item);
      var onBoard = state.added.some(function (a) {
        return a.id === item.id;
      });
      var b = tile(item.label, worn ? onBoard : null, function () {
        justPicked = item.id;
        if (worn) wear(item);
        else addFree(item);
      });
      // Pointing at a tile (with a mouse) shows where it would go.
      b.addEventListener("pointerenter", function (e) {
        if (e.pointerType === "mouse" && item.id !== justPicked) showPreview(item);
      });
      b.addEventListener("pointerleave", function () {
        justPicked = null;
        clearPreview();
      });
      // Dim a Snowman-tab tile once 2 are on the board (still focusable, so
      // a tap explains why rather than doing nothing).
      if (cat === "snowman" && snowmanAtLimit(item)) {
        b.classList.add("is-maxed");
        b.setAttribute("aria-disabled", "true");
        b.setAttribute("aria-label", item.label + " (2 on the picture already)");
      }
      var thumb = el("img", "snowpg-thumb", { alt: "" });
      thumb.src = base + (worn ? frontPart(item).src : item.src);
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

  // --- Preview -----------------------------------------------------------

  // A faint copy of the piece where a pick would put it (and the piece it
  // would replace dimmed). Stickers land somewhere random, so they don't
  // preview.
  function showPreview(item) {
    clearPreview();
    if (isWorn(item)) {
      var plan = planWear(item);
      if (!plan) return;
      var ghost = plan.swap ? { uid: 0, id: item.id, dx: plan.swap.dx, dy: plan.swap.dy, s: plan.swap.s } : { uid: 0, id: item.id, dx: plan.fit.dx, dy: plan.fit.dy, s: plan.fit.s };
      renderWorn(ghost, item, "is-ghost");
      if (plan.swap)
        [].forEach.call(board.querySelectorAll('.snowpg-piece[data-uid="' + plan.swap.uid + '"]'), function (p) {
          p.classList.add("is-dimmed");
        });
      return;
    }
    if (item.cat !== "snowman") return;
    var spot = planFree(item);
    if (!spot) return;
    var g = freeEl({ uid: 0, x: spot.x, y: spot.y, w: spot.w }, item);
    g.classList.add("is-ghost");
    g.removeAttribute("tabindex");
    g.removeAttribute("role");
    layers.snowman.appendChild(g);
  }

  function clearPreview() {
    if (!board) return;
    [].forEach.call(board.querySelectorAll(".snowpg-piece.is-ghost"), function (g) {
      g.remove();
    });
    [].forEach.call(board.querySelectorAll(".snowpg-piece.is-dimmed"), function (p) {
      p.classList.remove("is-dimmed");
    });
  }

  // --- Adding pieces -----------------------------------------------------

  // Height-to-width ratio of each free piece's image (filled in by build()).
  var aspects = {};

  function snowmanAtLimit(item) {
    return (
      state.added.filter(function (a) {
        return a.id === item.id;
      }).length >= PER_SNOWMAN_LIMIT
    );
  }

  // Where a hat, scarf, arms... would go: { swap: piece, keep } to replace a
  // piece, { fit } to add one, or null when both snowmen already have one.
  function planWear(item) {
    var cat = item.cat;
    var worn = piecesIn(cat);
    var sel = selected && find(selected);

    // A piece of this kind was tapped on the picture: swap it, in place
    // (and stay on it, so the next pick swaps it again).
    if (sel && pickedOnBoard && byId[sel.id].cat === cat) return { swap: sel, keep: true };

    var all = snowmen();
    var free = all.filter(function (sm) {
      return !worn.some(function (w) {
        return wears(sm, w);
      });
    });
    // No snowman yet: it goes where the first one will stand.
    if (worn.length < PER_SNOWMAN_LIMIT && (free.length || !all.length)) return { fit: free.length ? fitTo(free[0], cat) : { dx: 0, dy: 0, s: 1 } };
    // One snowman (or none): just swap what it's wearing.
    if (all.length < 2 && worn.length) return { swap: worn[0] };
    return null;
  }

  // Hats, scarves, arms and the rest: one per snowman, up to 2.
  function wear(item, quiet) {
    var plan = planWear(item);
    if (!plan) {
      if (!quiet) announce("Both snowmen have " + cats[item.cat].label.toLowerCase() + "! Tap the one you want to change on the picture, then pick a new one.");
      return;
    }
    if (!quiet) remember();
    var before = quiet ? null : dressedSnowmen();
    var a = plan.swap;
    if (a) {
      if (!quiet) swappedOut = a.uid;
      a.id = item.id;
      effects[a.uid] = { kind: "swap" };
    } else {
      a = { uid: ++addSeq, id: item.id, dx: plan.fit.dx, dy: plan.fit.dy, s: plan.fit.s, hx: plan.fit.dx, hy: plan.fit.dy };
      state.added.push(a);
      effects[a.uid] = { kind: "pop" };
    }
    selected = a.uid;
    pickedOnBoard = !!plan.keep;
    if (quiet) return;
    render();
    renderTray();
    announce(item.label + (plan.swap ? " swapped in" : " added"));
    celebrateNewlyDressed(before);
  }

  // Where a snowball or the ready-made snowman would land: the middle spot
  // or the one beside it (the same distance for every piece, so a second
  // stacked snowman lines up too). A spot is taken if this same piece
  // already sits there, or the other kind of snowman does (a ready-made one
  // versus snowballs). Null if 2 are on the board already.
  function planFree(item) {
    if (snowmanAtLimit(item)) return null;
    var w = item.w;
    var readyMade = item.id === "snowman-ready-made";
    var beside = item.x + w + SECOND_SNOWMAN_SHIFT <= BW + w * 0.1 ? SECOND_SNOWMAN_SHIFT : -SECOND_SNOWMAN_SHIFT;
    var spots = [0, beside];
    var at = function (off, test) {
      return state.added.some(function (a) {
        var other = byId[a.id];
        if (other.cat !== "snowman" || Math.abs(a.x - (other.x + off)) > 1 || Math.abs(a.y - other.y) > 1) return false;
        return test(a);
      });
    };
    var open = spots.filter(function (off) {
      return !at(off, function (a) {
        return a.id === item.id || readyMade !== (a.id === "snowman-ready-made");
      });
    });
    // Both taken (say, two ready-made snowmen): at least don't stack it on
    // an identical piece.
    if (!open.length)
      open = spots.filter(function (off) {
        return !at(off, function (a) {
          return a.id === item.id;
        });
      });
    return { x: item.x + (open.length ? open[0] : 0), y: item.y, w: w };
  }

  // Snowman parts and stickers.
  function addFree(item, quiet) {
    if (item.cat === "snowman" && snowmanAtLimit(item)) {
      announce("That's 2 already! Drag one off the picture to add another.");
      return;
    }
    var freeCount = state.added.filter(function (a) {
      return !isWorn(byId[a.id]);
    }).length;
    if (freeCount >= MAX_FREE) {
      announce("That's a lot! Drag something off the picture to make room.");
      return;
    }
    var w = item.w;
    var x, y;
    if (item.x !== undefined) {
      var spot = planFree(item);
      x = spot.x;
      y = spot.y;
    } else {
      var h = w * (aspects[item.id] || 1);
      var standing = w >= 400; // characters stand on the ground; small things go anywhere
      if (standing) {
        // Stand on whichever side has fewer characters, so a new one isn't
        // hidden behind the last.
        var left = 0;
        var right = 0;
        state.added.forEach(function (a) {
          if (byId[a.id].cat !== "sticker" || a.w < 400) return;
          if (a.x + a.w / 2 < BW / 2) left++;
          else right++;
        });
        var goLeft = left === right ? Math.random() < 0.5 : left < right;
        x = goLeft ? -w * 0.15 : BW - w * 0.85;
      } else {
        x = 80 + Math.random() * (BW - 160 - w);
      }
      y = standing ? GROUND_Y - h : 120 + Math.random() * (BH * 0.45);
    }
    if (!quiet) remember();
    var a = { uid: ++addSeq, id: item.id, x: x, y: y, w: w };
    state.added.push(a);
    effects[a.uid] = { kind: entrance(a, item) };
    selected = a.uid;
    pickedOnBoard = false;
    if (!quiet) {
      render();
      if (item.cat === "snowman") renderTray();
      announce(item.label + " added");
    }
  }

  // How a free piece arrives: the ready-made snowman and stickers pop in; a
  // snowball rolls in along the ground, or drops onto a snowball already
  // standing there (which gives a little squish).
  function entrance(a, item) {
    if (item.cat !== "snowman" || item.id === "snowman-ready-made") return "pop";
    var cx = a.x + a.w / 2;
    var under = state.added.filter(function (o) {
      var other = byId[o.id];
      return o !== a && other.cat === "snowman" && Math.abs(o.x + o.w / 2 - cx) < o.w / 2 && o.y > a.y;
    });
    under.forEach(function (o) {
      effects[o.uid] = { kind: "squish", delay: 380 };
    });
    return under.length ? "drop" : "roll";
  }

  // + / - (and the + and - keys) for the selected piece, kept within
  // MIN_SIZE..MAX_SIZE of its usual size. Free pieces grow from their
  // center; worn ones from their anchor ball, so they stay on the snowman.
  function resizeSelected(factor) {
    var a = selected && find(selected);
    if (!a) return;
    var item = byId[a.id];
    remember("size-" + a.uid);
    if (isWorn(item)) {
      a.s = clamp((a.s || 1) * factor, MIN_SIZE, MAX_SIZE);
    } else {
      var w = clamp(a.w * factor, item.w * MIN_SIZE, item.w * MAX_SIZE);
      var aspect = aspects[item.id] || 1;
      a.x -= (w - a.w) / 2;
      a.y -= ((w - a.w) * aspect) / 2;
      a.w = w;
    }
    var hadFocus = document.activeElement && document.activeElement.classList.contains("snowpg-piece");
    render();
    if (hadFocus) {
      var again = board.querySelector('.snowpg-piece[data-uid="' + a.uid + '"][tabindex="0"]');
      if (again) again.focus();
    }
    announce(factor > 1 ? "Bigger" : "Smaller");
  }

  function removeSelected() {
    if (selected) removePiece(selected);
  }

  function removePiece(uid) {
    remember();
    state.added = state.added.filter(function (a) {
      return a.uid !== uid;
    });
    selected = null;
    render();
    renderTray(); // a Snowman-tab tile at its limit may be free again
    announce("Taken away");
  }

  function startOver() {
    if (state.added.length || state.bg !== freshState().bg) remember();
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
    remember();
    state = freshState();
    // One snowman, sometimes two; each one either ready-made or snowballs.
    var readyMade = byId["snowman-ready-made"];
    var balls = itemsIn("snowman").filter(function (i) {
      return i !== readyMade;
    });
    var snowmen = Math.random() < 0.4 ? 2 : 1;
    for (var s = 0; s < snowmen; s++) {
      if (readyMade && (Math.random() < 0.5 || !balls.length)) addFree(readyMade, true);
      else
        balls.forEach(function (b) {
          addFree(b, true);
        });
    }
    // Dress each snowman: most things always, a few are a coin toss.
    for (var n = 0; n < snowmen; n++) {
      DATA.categories.forEach(function (c) {
        var list = itemsIn(c.id);
        if (!list.length || c.multi) return;
        var optional = c.id === "hair" || c.id === "outfit" || c.id === "headwear";
        if (!optional || Math.random() < 0.5) {
          selected = null;
          wear(pick(list), true);
        }
      });
    }
    state.bg = pick(DATA.backgrounds).id;
    var stickers = itemsIn("sticker");
    var count = Math.floor(Math.random() * 3);
    for (var i = 0; i < count; i++) addFree(pick(stickers), true);
    // Everything pops in one after another: snowmen first, then their clothes.
    effects = {};
    state.added.forEach(function (a, k) {
      effects[a.uid] = { kind: byId[a.id].cat === "snowman" ? "drop" : "pop", delay: k * 45 };
    });
    selected = null;
    render();
    renderTray();
    announce(snowmen === 2 ? "Surprise! Two brand-new snowmen" : "Surprise! A brand-new snowman");
    snowmenNow().forEach(function (sm, k) {
      setTimeout(function () {
        sparkle(sm);
      }, 500 + state.added.length * 45 + k * 200);
    });
  }

  // --- Fully dressed sparkle ---------------------------------------------

  function snowmenNow() {
    return snowmen().filter(function (sm) {
      return isDressed(sm);
    });
  }

  function isDressed(sm) {
    var on = {};
    state.added.forEach(function (a) {
      var item = byId[a.id];
      if (isWorn(item) && wears(sm, a)) on[item.cat] = true;
    });
    return (
      DRESSED.every(function (c) {
        return on[c] || !itemsIn(c).length;
      }) &&
      HEADWEAR.some(function (c) {
        return on[c];
      })
    );
  }

  // Keys ("x:y" of each snowman's head) of the snowmen dressed right now.
  function dressedSnowmen() {
    return snowmenNow().map(function (sm) {
      return Math.round(sm.head[0]) + ":" + Math.round(sm.head[1]);
    });
  }

  function celebrateNewlyDressed(before) {
    snowmenNow().forEach(function (sm) {
      if (before.indexOf(Math.round(sm.head[0]) + ":" + Math.round(sm.head[1])) < 0) {
        sparkle(sm);
        announce("Your snowman is all dressed up!");
      }
    });
  }

  function sparkle(sm) {
    var cx = sm.head[0];
    var cy = sm.head[1];
    var r = sm.head[2] * 0.75;
    for (var i = 0; i < 10; i++) {
      var ang = (i / 10) * Math.PI * 2 + Math.random() * 0.4;
      var dist = r * (0.8 + Math.random() * 0.5);
      var s = el("span", "snowpg-sparkle" + (i % 3 ? "" : " is-gold"));
      s.style.left = pct(cx + Math.cos(ang) * dist, BW);
      s.style.top = pct(cy + Math.sin(ang) * dist * 0.9, BH);
      s.style.animationDelay = i * 40 + "ms";
      fxLayer.appendChild(s);
    }
    setTimeout(function () {
      fxLayer.innerHTML = "";
    }, 1400);
  }

  // --- Rendering ---------------------------------------------------------

  function paintBackground(target, bg) {
    if (bg.image) {
      // Wide scenes on a narrower board: "focus" picks which part of the width shows.
      var fx = Math.round((bg.focus === undefined ? 0.5 : bg.focus) * 100);
      target.style.background = "url(" + new URL(base + bg.image, document.baseURI).href + ") " + fx + "% center / cover no-repeat";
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

    // A swapped piece's old look stays a moment and fades out.
    var leaving = [];
    if (swappedOut !== null) {
      [].forEach.call(board.querySelectorAll('.snowpg-piece[data-uid="' + swappedOut + '"]:not(.is-leaving)'), function (p) {
        leaving.push({ layer: p.parentNode, node: p });
      });
      swappedOut = null;
    }

    Object.keys(layers).forEach(function (id) {
      layers[id].innerHTML = "";
    });
    state.added.forEach(function (a) {
      var item = byId[a.id];
      if (isWorn(item)) renderWorn(a, item);
      else layers[item.cat].appendChild(freeEl(a, item));
    });
    leaving.forEach(function (l) {
      var p = l.node;
      p.className = "snowpg-piece is-leaving";
      p.removeAttribute("tabindex");
      p.removeAttribute("role");
      p.removeAttribute("aria-label");
      p.removeAttribute("data-uid");
      l.layer.appendChild(p);
      setTimeout(function () {
        p.remove();
      }, 400);
    });
    effects = {};
    placeTools();
  }

  function applyEffect(img, uid) {
    var fx = effects[uid];
    if (!fx) return;
    img.classList.add("fx-" + fx.kind);
    if (fx.delay) img.style.animationDelay = fx.delay + "ms";
  }

  // A worn piece gets one wrapper per layer it uses (a scarf has a front
  // and a "behind" part); all of them move together.
  function renderWorn(a, item, extraClass) {
    var wrappers = {};
    item.parts.forEach(function (p) {
      var where = p.behind ? "behind" : item.cat;
      if (!wrappers[where]) {
        var piece = el("div", "snowpg-piece");
        if (extraClass) piece.classList.add(extraClass);
        else piece.dataset.uid = a.uid;
        var anchor = ANCHORS[cats[item.cat].anchor];
        piece.style.transformOrigin = pct(anchor[0], BW) + " " + pct(anchor[1], BH);
        piece.style.transform = wornTransform(a);
        if (!p.behind) piece.classList.add("is-worn"); // casts a soft shadow onto the snowman
        if (!extraClass && selected === a.uid) piece.classList.add("is-selected");
        if (!extraClass && where === item.cat) {
          piece.tabIndex = 0;
          piece.setAttribute("role", "button");
          piece.setAttribute("aria-label", cats[item.cat].label + ": " + item.label + ". Use the arrow keys to move it, + and - to resize it, or Delete to take it away.");
        }
        layers[where].appendChild(piece);
        wrappers[where] = piece;
      }
      var img = partImg(p.src, p.x, p.y, p.w);
      if (!extraClass) applyEffect(img, a.uid);
      wrappers[where].appendChild(img);
    });
  }

  function wornTransform(a) {
    return "translate(" + pct(a.dx, BW) + "," + pct(a.dy, BH) + ") scale(" + (a.s || 1) + ")";
  }

  function freeEl(a, item) {
    var piece = el("div", "snowpg-piece", {
      tabindex: "0",
      role: "button",
      "aria-label": item.label + ". Use the arrow keys to move it, + and - to resize it, or Delete to take it away."
    });
    piece.dataset.uid = a.uid;
    var img = partImg(item.src, a.x, a.y, a.w);
    applyEffect(img, a.uid);
    piece.appendChild(img);
    if (selected === a.uid) piece.classList.add("is-selected");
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
      if (h.classList && h.classList.contains("snowpg-part") && h.parentNode.dataset.uid && opaqueAt(h, clientX, clientY)) return h.parentNode;
    }
    return null;
  }

  var drag = null;

  function onPointerDown(e) {
    if (e.target.closest && e.target.closest(".snowpg-tools")) return;
    var piece = pieceAt(e.clientX, e.clientY);
    if (!piece) {
      if (selected) {
        selected = null;
        render();
      }
      return;
    }
    e.preventDefault();
    selectPiece(+piece.dataset.uid);
    var r = board.getBoundingClientRect();
    drag = { startX: e.clientX, startY: e.clientY, unitX: BW / r.width, unitY: BH / r.height, board: r, start: currentPos(), before: snapshot(), moved: false };
    board.setPointerCapture(e.pointerId);
    board.addEventListener("pointermove", onPointerMove);
    board.addEventListener("pointerup", onPointerUp);
    board.addEventListener("pointercancel", onPointerUp);
  }

  function selectedPieces() {
    if (!selected) return [];
    return [].slice.call(board.querySelectorAll('.snowpg-piece[data-uid="' + selected + '"]'));
  }

  // Called when the visitor taps, drags or focuses a piece on the picture.
  function selectPiece(uid) {
    selected = uid;
    pickedOnBoard = true;
    [].forEach.call(board.querySelectorAll(".snowpg-piece.is-selected"), function (p) {
      p.classList.remove("is-selected");
    });
    selectedPieces().forEach(function (p) {
      p.classList.add("is-selected");
    });
    placeTools();
  }

  function currentPos() {
    var a = find(selected);
    return isWorn(byId[a.id]) ? { x: a.dx, y: a.dy } : { x: a.x, y: a.y };
  }

  function moveSelectedTo(x, y) {
    var a = find(selected);
    if (!a) return;
    if (isWorn(byId[a.id])) {
      a.dx = x;
      a.dy = y;
      selectedPieces().forEach(function (piece) {
        piece.style.transform = wornTransform(a);
      });
    } else {
      a.x = x;
      a.y = y;
      selectedPieces().forEach(function (piece) {
        var img = piece.querySelector("img");
        img.style.left = pct(x, BW);
        img.style.top = pct(y, BH);
      });
    }
    placeTools();
  }

  function onPointerMove(e) {
    if (!drag) return;
    if (!drag.moved && Math.abs(e.clientX - drag.startX) + Math.abs(e.clientY - drag.startY) > 3) {
      drag.moved = true;
      root.classList.add("is-dragging");
    }
    if (drag.moved) moveSelectedTo(drag.start.x + (e.clientX - drag.startX) * drag.unitX, drag.start.y + (e.clientY - drag.startY) * drag.unitY);
  }

  function onPointerUp(e) {
    board.removeEventListener("pointermove", onPointerMove);
    board.removeEventListener("pointerup", onPointerUp);
    board.removeEventListener("pointercancel", onPointerUp);
    root.classList.remove("is-dragging");
    if (!drag) return;
    var d = drag;
    drag = null;
    if (!d.moved) return;
    var r = d.board;
    // Anything dropped off the picture is taken away.
    if (selected && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) {
      history.push(d.before);
      lastTag = null;
      state.added = state.added.filter(function (a) {
        return a.uid !== selected;
      });
      selected = null;
      render();
      renderTray();
      updateUndo();
      announce("Taken away");
      return;
    }
    history.push(d.before);
    if (history.length > HISTORY_LIMIT) history.shift();
    lastTag = null;
    updateUndo();
    snapHome(find(selected));
  }

  // A worn piece let go near where it was fitted slides back onto it.
  function snapHome(a) {
    if (!a || !isWorn(byId[a.id]) || a.hx === undefined) return;
    var dist = Math.hypot(a.dx - a.hx, a.dy - a.hy);
    if (dist < 1 || dist > SNAP_DISTANCE) return;
    var pieces = selectedPieces();
    pieces.forEach(function (p) {
      p.classList.add("is-settling");
    });
    moveSelectedTo(a.hx, a.hy);
    setTimeout(function () {
      pieces.forEach(function (p) {
        p.classList.remove("is-settling");
      });
    }, 300);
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
    if ((e.ctrlKey || e.metaKey) && (e.key === "z" || e.key === "Z")) {
      undo();
      e.preventDefault();
      return;
    }
    var piece = e.target.closest && e.target.closest(".snowpg-piece");
    if (!piece) return;
    if (e.key === "Delete" || e.key === "Backspace") {
      removePiece(+piece.dataset.uid);
      tabs[0].btn.focus();
      e.preventDefault();
      return;
    }
    if (e.key === "+" || e.key === "=" || e.key === "-" || e.key === "_") {
      selectPiece(+piece.dataset.uid);
      resizeSelected(e.key === "-" || e.key === "_" ? 1 / SIZE_STEP : SIZE_STEP);
      e.preventDefault();
      return;
    }
    var step = e.shiftKey ? NUDGE * 3 : NUDGE;
    var d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (!d) return;
    e.preventDefault();
    selectPiece(+piece.dataset.uid);
    remember("move-" + selected);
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
          var focus = bg.focus === undefined ? 0.5 : bg.focus;
          ctx.drawImage(img, (w - img.naturalWidth * s) * focus, (h - img.naturalHeight * s) / 2, img.naturalWidth * s, img.naturalHeight * s);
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
        for (var i = 0; i < 90; i++) {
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

    // Paint every piece in board order, from its numbers (not the screen,
    // where something may still be popping in). Images are the ones already
    // on screen, same-origin, so the canvas stays exportable.
    function drawPieces() {
      var k = w / BW;
      [].forEach.call(board.querySelectorAll(".snowpg-piece[data-uid] .snowpg-part"), function (img) {
        if (!img.naturalWidth) return;
        var piece = img.parentNode;
        var a = find(+piece.dataset.uid);
        if (!a) return;
        var x = (parseFloat(img.style.left) / 100) * BW;
        var y = (parseFloat(img.style.top) / 100) * BH;
        var pw = (parseFloat(img.style.width) / 100) * BW;
        var ph = (pw * img.naturalHeight) / img.naturalWidth;
        if (isWorn(byId[a.id])) {
          var o = ANCHORS[cats[byId[a.id].cat].anchor];
          var s = a.s || 1;
          x = o[0] + s * (x - o[0]) + a.dx;
          y = o[1] + s * (y - o[1]) + a.dy;
          pw *= s;
          ph *= s;
        }
        // The same soft shadow worn pieces have on screen (see playground.css).
        var worn = piece.classList.contains("is-worn");
        ctx.shadowColor = worn ? "rgba(55, 80, 115, 0.35)" : "transparent";
        ctx.shadowOffsetY = worn ? 2 : 0;
        ctx.shadowBlur = worn ? 4 : 0;
        try {
          ctx.drawImage(img, x * k, y * k, pw * k, ph * k);
        } catch (err) {
          /* an image that can't be drawn is skipped rather than failing the save */
        }
      });
      ctx.shadowColor = "transparent";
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
    return [].filter.call(root.querySelectorAll('button:not([hidden]):not(:disabled), [tabindex="0"]'), function (n) {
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
    fitBoard();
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
