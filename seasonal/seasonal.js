(function renderSeasonalLayer() {
  var CONFIG = window.SEASONS_CONFIG || {};
  var mount = document.getElementById("seasonal-mount");

  function todayStr() {
    var d = new Date();
    var m = String(d.getMonth() + 1).padStart(2, "0");
    var day = String(d.getDate()).padStart(2, "0");
    return d.getFullYear() + "-" + m + "-" + day;
  }

  function resolveSeason() {
    var params = new URLSearchParams(window.location.search);
    var override = params.get("season");
    if (override) {
      if (override === "none") return null;
      // Own keys only, so "?season=constructor" etc. can't pick up built-ins.
      if (Object.prototype.hasOwnProperty.call(CONFIG, override)) return override;
      return null;
    }
    var today = todayStr();
    for (var key in CONFIG) {
      var s = CONFIG[key];
      if (s.start && s.end && today >= s.start && today <= s.end) return key;
    }
    return null;
  }

  var activeKey = resolveSeason();
  if (!activeKey) return;
  var season = CONFIG[activeKey];
  if (!season) return;
  document.documentElement.classList.add("season-" + activeKey);

  if (mount) {

  function escapeAttr(str) {
    return String(str).replace(/"/g, "&quot;");
  }

  function cardHTML(card) {
    return (
      '<article class="card seasonal-card">' +
      '<button type="button" class="card-image card-preview-trigger" data-pdf="' +
      escapeAttr(card.pdf) +
      '" data-title="' +
      escapeAttr(card.title) +
      '" aria-label="Preview ' +
      escapeAttr(card.title) +
      '">' +
      '<img src="' +
      escapeAttr(card.preview) +
      '" alt="' +
      escapeAttr(card.previewAlt) +
      '" width="' +
      card.width +
      '" height="' +
      card.height +
      '" loading="lazy" />' +
      '<span class="preview-overlay" aria-hidden="true">' +
      '<span class="preview-overlay-icon">&#128270;</span>' +
      '<span class="preview-overlay-label">Click to preview</span>' +
      "</span>" +
      "</button>" +
      "<h3>" +
      card.title +
      "</h3>" +
      "<p>" +
      card.desc +
      "</p>" +
      '<div class="card-actions">' +
      '<button type="button" class="btn btn-ghost btn-small card-preview-trigger" data-pdf="' +
      escapeAttr(card.pdf) +
      '" data-title="' +
      escapeAttr(card.title) +
      '">Preview</button>' +
      '<a href="' +
      escapeAttr(card.pdf) +
      '" download class="btn btn-small">Download PDF</a>' +
      "</div>" +
      "</article>"
    );
  }

  var html = '<div class="seasonal-banner">';
  if (season.eyebrow) {
    html += '<p class="seasonal-eyebrow">' + season.eyebrow + "</p>";
  }
  html += '<h3 class="seasonal-heading">' + season.heading + "</h3>";
  if (season.intro) {
    html += '<p class="seasonal-sub">' + season.intro + "</p>";
  }
  // The playground can open later than its season ("start"); a ?season=
  // preview shows it anytime.
  var previewing = new URLSearchParams(window.location.search).has("season");
  if (season.playground && (previewing || !season.playground.start || todayStr() >= season.playground.start)) {
    html +=
      '<p class="seasonal-playground-cta"><button type="button" class="btn btn-primary seasonal-playground-open">' +
      season.playground.label +
      "</button></p>";
  }
  html += "</div>";

  // Reserved strip for the snowman scene (filled in by the decor code below),
  // so the cards don't jump when the scene's images load.
  if (season.decor && season.decor.snowmanScene) {
    html += '<div class="seasonal-scene" aria-hidden="true"></div>';
  }

  if (season.cards && season.cards.length) {
    html += '<div class="card-grid seasonal-card-grid">';
    for (var i = 0; i < season.cards.length; i++) {
      html += cardHTML(season.cards[i]);
    }
    html += "</div>";

    if (season.pack) {
      html +=
        '<div class="seasonal-pack"><a href="' +
        escapeAttr(season.pack.pdf) +
        '" download class="btn btn-primary">' +
        season.pack.label +
        "</a></div>";
    }
  }

  mount.innerHTML = html;

  // The playground's code, styles and pieces load the first time someone
  // opens it, so visitors who never do don't download any of it.
  var playgroundBtn = mount.querySelector(".seasonal-playground-open");
  if (playgroundBtn) {
    playgroundBtn.addEventListener("click", function () {
      var dir = season.playground.dir;
      if (window.SnowPlayground) {
        window.SnowPlayground.open({ base: dir, opener: playgroundBtn });
        return;
      }
      var label = playgroundBtn.textContent;
      playgroundBtn.disabled = true;
      playgroundBtn.textContent = "Loading…";
      var css = document.createElement("link");
      css.rel = "stylesheet";
      css.href = dir + "playground.css";
      document.head.appendChild(css);
      function load(src, next) {
        var tag = document.createElement("script");
        tag.src = src;
        tag.onload = next;
        tag.onerror = function () {
          playgroundBtn.disabled = false;
          playgroundBtn.textContent = "Couldn't load — tap to try again";
        };
        document.body.appendChild(tag);
      }
      load(dir + "items.js", function () {
        load(dir + "playground.js", function () {
          playgroundBtn.disabled = false;
          playgroundBtn.textContent = label;
          window.SnowPlayground.open({ base: dir, opener: playgroundBtn });
        });
      });
    });
  }

  }

  /* ---- Decorations ---- */
  var decor = season.decor;
  if (!decor) return;

  var DECOR_KEY = "seasonalDecorOff";
  var decorOff = window.localStorage && window.localStorage.getItem(DECOR_KEY) === "1";

  // Decor pieces that swap real page content (not just CSS-hidden overlays)
  // register here to be told when the toggle flips.
  var decorListeners = [];

  function applyDecorState() {
    document.documentElement.classList.toggle("seasonal-decor-off", decorOff);
    decorListeners.forEach(function (fn) {
      fn(decorOff);
    });
  }

  var toggleBtn = document.createElement("button");
  toggleBtn.type = "button";
  toggleBtn.className = "seasonal-decor-toggle btn btn-ghost btn-small";
  // The label shows on desktop; phones get the icon alone (see seasonal.css)
  // so the fixed button can't sit on top of page content or its buttons.
  var toggleIcon = document.createElement("span");
  toggleIcon.className = "seasonal-decor-toggle-icon";
  toggleIcon.setAttribute("aria-hidden", "true");
  toggleIcon.textContent = "\u2728";
  var toggleLabel = document.createElement("span");
  toggleLabel.className = "seasonal-decor-toggle-label";
  toggleBtn.appendChild(toggleIcon);
  toggleBtn.appendChild(toggleLabel);

  function updateToggleLabel() {
    var label = decorOff ? "Turn on decorations" : "Turn off decorations";
    toggleLabel.textContent = label;
    toggleBtn.setAttribute("aria-label", label);
    toggleBtn.title = label;
  }
  updateToggleLabel();

  toggleBtn.addEventListener("click", function () {
    decorOff = !decorOff;
    applyDecorState();
    updateToggleLabel();
    try {
      if (window.localStorage) {
        if (decorOff) window.localStorage.setItem(DECOR_KEY, "1");
        else window.localStorage.removeItem(DECOR_KEY);
      }
    } catch (e) {
      /* localStorage unavailable (private mode) — toggle still works for this page view */
    }
  });
  document.body.appendChild(toggleBtn);
  applyDecorState();

  if (decor.lights) {
    var lights = document.createElement("div");
    lights.className = "seasonal-lights";
    lights.setAttribute("aria-hidden", "true");
    var lightEdges = [
      { cls: "seasonal-lights-top", count: 16 },
      { cls: "seasonal-lights-right", count: 9 },
      { cls: "seasonal-lights-bottom", count: 16 },
      { cls: "seasonal-lights-left", count: 9 }
    ];
    lightEdges.forEach(function (edge) {
      var strip = document.createElement("div");
      strip.className = "seasonal-lights-edge " + edge.cls;
      for (var b = 0; b < edge.count; b++) {
        var bulb = document.createElement("span");
        bulb.className = "seasonal-light";
        strip.appendChild(bulb);
      }
      lights.appendChild(strip);
    });
    document.body.insertBefore(lights, document.body.firstChild);
  }

  // Light string (winter): wire that sags between hooks with a bulb at the
  // bottom of each sag, drawn as repeating SVG tiles along each edge, plus
  // two glow layers that twinkle out of step. Optional ribbon bows sit on
  // the top corners.
  if (decor.lightString) {
    var lightString = document.createElement("div");
    lightString.className = "seasonal-string";
    lightString.setAttribute("aria-hidden", "true");
    // Absolute URLs: these end up inside CSS custom properties, and a
    // relative url() there would resolve against seasonal.css's folder.
    var stringArt = new URL("seasonal/" + activeKey + "/decor/", document.baseURI).href;
    ["h", "v"].forEach(function (o) {
      lightString.style.setProperty("--string-" + o, "url(" + stringArt + "light-string-" + o + ".svg)");
      lightString.style.setProperty("--glow-a-" + o, "url(" + stringArt + "light-glow-a-" + o + ".svg)");
      lightString.style.setProperty("--glow-b-" + o, "url(" + stringArt + "light-glow-b-" + o + ".svg)");
      lightString.style.setProperty("--pulse-" + o, "url(" + stringArt + "light-pulse-" + o + ".svg)");
    });
    ["top", "bottom", "left", "right"].forEach(function (side) {
      var strip = document.createElement("div");
      strip.className = "seasonal-string-edge seasonal-string-" + side;
      // Brighter glows that light up a few bulbs at a time as a chase runs
      // around the trim (seasonal.css).
      var pulse = document.createElement("span");
      pulse.className = "seasonal-string-pulse";
      strip.appendChild(pulse);
      lightString.appendChild(strip);
    });
    if (decor.ribbons) {
      ["left", "right"].forEach(function (side) {
        var bow = document.createElement("img");
        bow.className = "seasonal-ribbon seasonal-ribbon-" + side;
        bow.src = stringArt + "ribbon-bow.svg";
        bow.alt = "";
        lightString.appendChild(bow);
      });
    }
    document.body.insertBefore(lightString, document.body.firstChild);
  }

  if (decor.overlay) {
    var overlay = document.createElement("div");
    overlay.className = "seasonal-overlay";
    overlay.setAttribute("aria-hidden", "true");
    document.body.insertBefore(overlay, document.body.firstChild);
  }

  if (decor.flyers && decor.flyers.length) {
    var FLYER_POOL_SIZE = 6;
    var FLYER_LANES = 5;
    var FLYER_EDGE_PAD = 80;

    var flyerSlots = [];
    for (var fi = 0; fi < FLYER_POOL_SIZE; fi++) {
      var name = decor.flyers[fi % decor.flyers.length];
      var img = document.createElement("img");
      img.className = "seasonal-flyer";
      img.src = "seasonal/" + activeKey + "/decor/" + name + ".svg";
      img.alt = "";
      img.setAttribute("aria-hidden", "true");
      document.body.appendChild(img);
      flyerSlots.push({ el: img, busy: false });
    }

    function randomEdgePoint() {
      var edge = Math.floor(Math.random() * 4);
      var along = Math.random();
      if (edge === 0) return { x: along * window.innerWidth, y: -FLYER_EDGE_PAD };
      if (edge === 1) return { x: window.innerWidth + FLYER_EDGE_PAD, y: along * window.innerHeight };
      if (edge === 2) return { x: along * window.innerWidth, y: window.innerHeight + FLYER_EDGE_PAD };
      return { x: -FLYER_EDGE_PAD, y: along * window.innerHeight };
    }

    function launchFlight() {
      var idle = flyerSlots.filter(function (slot) {
        return !slot.busy;
      });
      if (!idle.length) return;
      var slot = idle[Math.floor(Math.random() * idle.length)];
      slot.busy = true;
      var el = slot.el;
      var start = randomEdgePoint();
      var end = randomEdgePoint();

      el.classList.remove("flying");
      el.style.transition = "none";
      el.style.left = start.x + "px";
      el.style.top = start.y + "px";
      el.style.transform = "translate(0px, 0px)";
      void el.offsetWidth;
      el.style.transition = "";
      el.style.transform = "translate(" + (end.x - start.x) + "px, " + (end.y - start.y) + "px)";
      el.classList.add("flying");
      el.addEventListener(
        "transitionend",
        function handler(e) {
          if (e.propertyName !== "transform") return;
          el.classList.remove("flying");
          el.removeEventListener("transitionend", handler);
          slot.busy = false;
        }
      );
    }

    function scheduleLane(isFirst) {
      var delay = isFirst ? 4000 + Math.random() * 4000 : 15000 + Math.random() * 10000;
      setTimeout(function () {
        if (
          document.visibilityState === "visible" &&
          !decorOff &&
          !document.documentElement.classList.contains("seasonal-decor-off")
        ) {
          launchFlight();
        }
        scheduleLane(false);
      }, delay);
    }

    for (var lane = 0; lane < FLYER_LANES; lane++) {
      scheduleLane(true);
    }
  }

  if (decor.bouncer) {
    var BOUNCER_SIZE = 72;
    var bouncer = document.createElement("img");
    bouncer.className = "seasonal-bouncer";
    bouncer.src = "seasonal/" + activeKey + "/decor/" + decor.bouncer + ".svg";
    bouncer.alt = "";
    bouncer.setAttribute("aria-hidden", "true");
    document.body.appendChild(bouncer);

    var bx = Math.random() * Math.max(window.innerWidth - BOUNCER_SIZE, 0);
    var by = Math.random() * Math.max(window.innerHeight - BOUNCER_SIZE, 0);
    var bvx = (Math.random() < 0.5 ? -1 : 1) * (0.08 + Math.random() * 0.06);
    var bvy = (Math.random() < 0.5 ? -1 : 1) * (0.08 + Math.random() * 0.06);
    var brot = 0;
    var BOUNCER_SPIN_SPEED = decor.bouncerTwirl ? 0.03 : 0; // deg/ms, ~1 turn per ~3.3s
    var lastTick = null;

    function bounceTick(timestamp) {
      requestAnimationFrame(bounceTick);

      if (
        document.visibilityState !== "visible" ||
        decorOff ||
        document.documentElement.classList.contains("seasonal-decor-off")
      ) {
        lastTick = null;
        return;
      }
      if (lastTick === null) {
        lastTick = timestamp;
        return;
      }

      var dt = Math.min(timestamp - lastTick, 50);
      lastTick = timestamp;

      bx += bvx * dt;
      by += bvy * dt;

      var maxX = window.innerWidth - BOUNCER_SIZE;
      var maxY = window.innerHeight - BOUNCER_SIZE;
      if (bx <= 0) {
        bx = 0;
        bvx = Math.abs(bvx);
      } else if (bx >= maxX) {
        bx = maxX;
        bvx = -Math.abs(bvx);
      }
      if (by <= 0) {
        by = 0;
        bvy = Math.abs(bvy);
      } else if (by >= maxY) {
        by = maxY;
        bvy = -Math.abs(bvy);
      }

      var transform = "translate(" + bx + "px, " + by + "px)";
      if (BOUNCER_SPIN_SPEED) {
        brot = (brot + BOUNCER_SPIN_SPEED * dt) % 360;
        transform += " rotate(" + brot + "deg)";
      }
      bouncer.style.transform = transform;
    }
    requestAnimationFrame(bounceTick);
  }

  // Set by the leaf-pile block below (if active) so a landing falling-leaf
  // can feed a new piece into the pile. Declared here so it exists
  // regardless of block order -- assignment always completes before any
  // animationend event can fire, since events only fire after this
  // synchronous script body finishes running.
  var onLeafLand = null;

  if (decor.leaves && decor.leaves.length) {
    var LEAF_POOL_SIZE = 10;

    function randomizeLeaf(el) {
      var name = decor.leaves[Math.floor(Math.random() * decor.leaves.length)];
      var size = 26 + Math.random() * 18;
      var duration = 9 + Math.random() * 7;
      var delay = Math.random() * 8;
      var sway = 40 + Math.random() * 60;
      el.src = "seasonal/" + activeKey + "/decor/" + name + ".svg";
      el.style.width = size + "px";
      el.style.left = Math.random() * 100 + "vw";
      el.style.setProperty("--leaf-duration", duration + "s");
      el.style.setProperty("--leaf-delay", delay + "s");
      el.style.setProperty("--leaf-sway", sway + "px");
      el.style.animation = "none";
      void el.offsetWidth;
      el.style.animation = "";
    }

    for (var li = 0; li < LEAF_POOL_SIZE; li++) {
      var leafEl = document.createElement("img");
      leafEl.className = "seasonal-leaf";
      leafEl.alt = "";
      leafEl.setAttribute("aria-hidden", "true");
      randomizeLeaf(leafEl);
      leafEl.addEventListener("animationend", function (e) {
        if (onLeafLand) onLeafLand();
        randomizeLeaf(e.target);
      });
      document.body.appendChild(leafEl);
    }
  }

  if (decor.pumpkinCluster) {
    var pumpkinCluster = document.createElement("img");
    pumpkinCluster.className = "seasonal-pumpkin-cluster";
    pumpkinCluster.src = "seasonal/" + activeKey + "/decor/pumpkin-cluster.svg";
    pumpkinCluster.alt = "";
    pumpkinCluster.setAttribute("aria-hidden", "true");
    document.body.appendChild(pumpkinCluster);
  }

  if (decor.scarecrowAnchor) {
    // Two-layer structure: the outer wrapper holds position + the walking
    // translateX (a JS-driven transition), the inner image holds the
    // continuous jig bounce (a CSS keyframe animation). They have to live
    // on separate elements -- both would otherwise be fighting to set the
    // same element's `transform`.
    var SCARECROW_WALK_DISTANCE = 220;

    var scarecrowWrap = document.createElement("div");
    scarecrowWrap.className = "seasonal-scarecrow-walker";
    scarecrowWrap.setAttribute("aria-hidden", "true");
    var scarecrowEl = document.createElement("img");
    scarecrowEl.className = "seasonal-scarecrow-anchor";
    scarecrowEl.alt = "";
    scarecrowWrap.appendChild(scarecrowEl);
    document.body.appendChild(scarecrowWrap);

    function setScarecrowFrame(name) {
      scarecrowEl.src = "seasonal/" + activeKey + "/decor/" + name + ".webp";
    }
    function setScarecrowFacing(mirrored) {
      scarecrowEl.style.animationName = mirrored ? "seasonal-scarecrow-jig-mirrored" : "seasonal-scarecrow-jig";
    }
    setScarecrowFrame("scarecrow-front");
    setScarecrowFacing(false);

    // Idle (facing home) -> turn (brief side-view) -> walk out -> idle ->
    // turn -> walk back -> repeat. The art has no walk-cycle leg frames, so
    // "walking" is the whole figure sliding while the jig bounce keeps it
    // feeling alive, with the side view standing in for the turn itself.
    var scarecrowAtHome = true;

    function scarecrowCycle() {
      // turn
      setScarecrowFrame("scarecrow-side");
      setTimeout(function () {
        scarecrowAtHome = !scarecrowAtHome;
        setScarecrowFrame("scarecrow-front");
        setScarecrowFacing(!scarecrowAtHome);
        scarecrowWrap.style.transition = "transform 3.5s ease-in-out";
        scarecrowWrap.style.transform = scarecrowAtHome
          ? "translateX(0)"
          : "translateX(-" + SCARECROW_WALK_DISTANCE + "px)";
        var settleDelay = 3500 + (scarecrowAtHome ? 12000 + Math.random() * 8000 : 4000 + Math.random() * 3000);
        setTimeout(scarecrowCycle, settleDelay);
      }, 550);
    }
    setTimeout(scarecrowCycle, 12000 + Math.random() * 8000);
  }

  if (decor.trim) {
    var trim = document.createElement("div");
    trim.className = "seasonal-trim";
    trim.setAttribute("aria-hidden", "true");
    var trimTileH = "url(seasonal/" + activeKey + "/decor/vine-tile-h.svg)";
    var trimTileV = "url(seasonal/" + activeKey + "/decor/vine-tile-v.svg)";
    [
      { side: "top", tile: trimTileH },
      { side: "bottom", tile: trimTileH },
      { side: "left", tile: trimTileV },
      { side: "right", tile: trimTileV }
    ].forEach(function (edge) {
      var strip = document.createElement("div");
      strip.className = "seasonal-trim-edge seasonal-trim-" + edge.side;
      strip.style.backgroundImage = edge.tile;
      trim.appendChild(strip);
    });
    document.body.insertBefore(trim, document.body.firstChild);
  }

  if (decor.leafPile && decor.leaves && decor.leaves.length) {
    var PILE_BOX_WIDTH = 320;
    var PILE_MAX_PIECES = 40;
    var PILE_EXPLODE_MS = 600;
    var pilePool = decor.leaves.concat(["acorn"]);

    var pileBox = document.createElement("div");
    pileBox.className = "seasonal-leaf-pile";
    pileBox.setAttribute("aria-hidden", "true");
    document.body.appendChild(pileBox);

    // No timer, no auto-explode: the pile just keeps growing as leaves land
    // (up to a practical cap) until a visitor clicks it. "settling" is a
    // brief technical cooldown covering the burst transition only, so a
    // leaf landing mid-explosion doesn't spawn a piece into a pile that's
    // still mid-animation.
    var pileState = "collecting"; // "collecting" | "settling"
    var pilePieces = [];

    function addPilePiece() {
      if (pileState !== "collecting" || pilePieces.length >= PILE_MAX_PIECES) return;
      var name = pilePool[Math.floor(Math.random() * pilePool.length)];
      var piece = document.createElement("img");
      piece.className = "seasonal-pile-piece";
      piece.src = "seasonal/" + activeKey + "/decor/" + name + ".svg";
      piece.alt = "";
      var size = 30 + Math.random() * 18;
      var spread = Math.min(26 + pilePieces.length * 2.4, 140);
      var offsetX = (Math.random() * 2 - 1) * spread;
      piece.style.width = size + "px";
      piece.style.left = PILE_BOX_WIDTH / 2 + offsetX + "px";
      piece.style.bottom = Math.random() * 10 + "px";
      piece.style.setProperty("--pile-rotate", Math.random() * 50 - 25 + "deg");
      piece.style.transform = "rotate(var(--pile-rotate))";
      pileBox.appendChild(piece);
      pilePieces.push(piece);
    }

    function explodePile() {
      if (pileState !== "collecting" || !pilePieces.length) return;
      pileState = "settling";
      pilePieces.forEach(function (piece) {
        var angle = Math.random() * Math.PI * 2;
        var dist = 70 + Math.random() * 100;
        var dx = Math.cos(angle) * dist;
        var dy = Math.sin(angle) * dist * -1 - 30;
        piece.style.transition =
          "transform " + PILE_EXPLODE_MS / 1000 + "s ease-out, opacity " + PILE_EXPLODE_MS / 1000 + "s ease-out";
        piece.style.transform =
          "rotate(var(--pile-rotate)) translate(" + dx + "px, " + dy + "px) rotate(" + (Math.random() * 180 - 90) + "deg)";
        piece.style.opacity = "0";
      });
      setTimeout(function () {
        pileBox.innerHTML = "";
        pilePieces = [];
        pileState = "collecting";
      }, PILE_EXPLODE_MS + 50);
    }

    pileBox.addEventListener("click", explodePile);
    onLeafLand = addPilePiece;
  }

  if (decor.cardAccent) {
    document.documentElement.classList.add("seasonal-card-accent");
  }

  if (decor.snowmanScene) {
    var sceneStage = document.querySelector(".seasonal-scene");
    if (sceneStage) startSnowmanScene(sceneStage, "seasonal/" + activeKey + "/decor/");
  }

  // Selena rolls each snowball in (big, middle, head) and builds a snowman on
  // a snow pile: the big ball climbs the pile and becomes the base, and she
  // lifts the other two onto it. The parts pop on, she tosses snow in the
  // air to celebrate while Buttons watches, the finished scene holds, then
  // the whole thing resets and plays again. Phones and reduced-motion
  // visitors get the finished scene standing still (phones add a periodic
  // snow toss).
  //
  // Everything lives in a "world" measured in sprite pixels (the webps are
  // ~2x their on-screen size, all at one shared scale -- see
  // process-winter-decor.py); the world is scaled down to fit the stage.
  function startSnowmanScene(stage, dir) {
    var WORLD_H = 640; // a little headroom above Selena for the snow toss
    var B = 173; // snowman base diameter
    var PUSH_W = 391;
    var PUSH_HANDS_X = 213; // where a ball's near side meets her mittens, in the pushing frames
    var PUSH_HANDS_Y = 150; // bottom of her mittens above the ground
    var LIFT_W = 306;
    var LIFT_BALL = { x: 252, y: 275 }; // ball in her hands, from left / ground
    var CELEBRATE_HAND = { x: 0.86, y: 0.93 }; // raised mitten, as a share of the pose
    var PILE_W = 1.75 * B;
    var PILE_LIFT = 42; // how far the base sits up on the pile
    var HOLD_MS = 45000;
    var COMPACT_WIDTH = 640;

    // Snowman layout, measured against the author's finished-snowman art:
    // [key, image, width (x B), center x (x B), center height (x B)].
    // Heights are above the top of the pile. Listed back to front.
    var PARTS = [
      ["armLeft", "snowman-arm-left", 0.55, -0.56, 1.4],
      ["armRight", "snowman-arm-right", 0.55, 0.56, 1.4],
      ["base", "snowball-big", 1.0, 0, 0.5],
      ["middle", "snowball-middle", 0.72, 0, 1.26],
      ["head", "snowball-small", 0.68, 0, 1.88],
      ["buttons", "snowman-buttons", 0.095, 0.05, 1.13],
      ["face", "snowman-face", 0.47, 0.01, 1.86],
      ["nose", "snowman-nose", 0.21, 0.13, 1.88],
      ["scarf", "snowman-scarf", 0.76, -0.05, 1.25],
      ["hat", "snowman-hat", 0.64, 0, 2.4]
    ];

    var reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var world = document.createElement("div");
    world.className = "seasonal-scene-world";
    stage.appendChild(world);

    var pending = [];
    function sprite(name, cls, parent) {
      var img = document.createElement("img");
      img.alt = "";
      img.className = "seasonal-scene-sprite" + (cls ? " " + cls : "");
      img.src = dir + name + ".webp";
      (parent || world).appendChild(img);
      pending.push(
        new Promise(function (resolve) {
          if (img.complete && img.naturalWidth) resolve();
          else {
            img.onload = resolve;
            img.onerror = resolve;
          }
        })
      );
      return img;
    }
    function mover() {
      var el = document.createElement("div");
      el.className = "seasonal-scene-mover";
      world.appendChild(el);
      return el;
    }

    var pile = sprite("snow-pile");
    var part = {};
    PARTS.forEach(function (p) {
      part[p[0]] = sprite(p[1]);
    });

    // Selena pushing: the rolling ball sits behind her so her mittens
    // overlap it. Its art is swapped for each of the three balls.
    var push = mover();
    var rollBalls = {
      big: sprite("snowball-big", "seasonal-scene-ball", push),
      middle: sprite("snowball-middle", "seasonal-scene-ball", push),
      head: sprite("snowball-small", "seasonal-scene-ball", push)
    };
    var pushFrames = [];
    for (var pf = 1; pf <= 4; pf++) pushFrames.push(sprite("selena-pushing-" + pf, "seasonal-scene-frame", push));
    var lift = sprite("selena-lift");
    var scoop = sprite("selena-scoop");
    var celebrate = sprite("selena-celebrate");

    var trot = mover();
    var trotFrames = [];
    for (var bf = 1; bf <= 4; bf++) trotFrames.push(sprite("buttons-trot-right-" + bf, "seasonal-scene-frame", trot));
    var sit = sprite("buttons-sit");
    var puff = sprite("snow-pile", "seasonal-scene-fx");
    var toss = sprite("snow-toss", "seasonal-scene-fx");
    var flakes = [];
    for (var fl = 0; fl < 14; fl++) {
      var flake = document.createElement("span");
      flake.className = "seasonal-scene-flake";
      world.appendChild(flake);
      flakes.push(flake);
    }

    var layout = {};
    var timers = [];
    var cycles = [];

    function at(ms, fn) {
      timers.push(setTimeout(fn, ms));
    }
    function show(el) {
      el.classList.add("is-on");
    }
    function hide(el) {
      el.classList.remove("is-on");
    }
    function place(el, left, bottom, width) {
      el.style.left = left + "px";
      el.style.bottom = bottom + "px";
      if (width) el.style.width = width + "px";
    }
    // Flip through animation frames (a walk/trot cycle) until stopped. The
    // last frame stays up so its mover can cross-fade into the next pose.
    function cycleFrames(frames, ms) {
      var i = 0;
      frames.forEach(hide);
      show(frames[0]);
      var id = setInterval(function () {
        hide(frames[i]);
        i = (i + 1) % frames.length;
        show(frames[i]);
      }, ms);
      cycles.push(id);
      return function stop() {
        clearInterval(id);
      };
    }

    function measure() {
      var k = stage.clientHeight / WORLD_H;
      var w = stage.clientWidth / k;
      world.style.width = w + "px";
      world.style.transform = "scale(" + k + ")";
      layout.compact = stage.clientWidth < COMPACT_WIDTH;
      layout.sx = w * (layout.compact ? 0.5 : 0.6); // snowman center
      place(pile, layout.sx - PILE_W / 2, 0, PILE_W);
      PARTS.forEach(function (p) {
        var img = part[p[0]];
        var pw = p[2] * B;
        var ph = img.naturalWidth ? (pw * img.naturalHeight) / img.naturalWidth : pw;
        place(img, layout.sx + p[3] * B - pw / 2, PILE_LIFT + p[4] * B - ph / 2, pw);
        img.dataset.h = ph;
      });
      // Selena stands at the foot of the pile to lift, scoop and celebrate;
      // those poses share one right-hand edge.
      layout.liftLeft = layout.sx - PILE_W / 2 + 18 - LIFT_W;
      var right = layout.liftLeft + LIFT_W;
      place(lift, layout.liftLeft, 0);
      place(scoop, right - scoop.naturalWidth, 0);
      place(celebrate, right - celebrate.naturalWidth, 0);
      layout.sitLeft = layout.sx + PILE_W / 2 - 30;
      place(sit, layout.sitLeft, 0);
    }

    function finishedScene() {
      show(pile);
      PARTS.forEach(function (p) {
        show(part[p[0]]);
      });
      show(celebrate);
      show(sit);
    }

    function puffAt(cx, bottom, width) {
      place(puff, cx - width / 2, bottom, width);
      puff.animate(
        [
          { opacity: 0, transform: "scale(0.5)" },
          { opacity: 0.95, transform: "scale(1)", offset: 0.35 },
          { opacity: 0, transform: "scale(1.25)" }
        ],
        { duration: 750, easing: "ease-out" }
      );
    }

    // Celebration: a handful of snow flung up from her raised mitten that
    // drifts back down, plus a soft burst of powder.
    function snowToss() {
      var hx = parseFloat(celebrate.style.left) + celebrate.naturalWidth * CELEBRATE_HAND.x;
      var hy = celebrate.naturalHeight * CELEBRATE_HAND.y;
      place(toss, hx - 100, hy - 90, 200);
      toss.animate(
        [
          { opacity: 0, transform: "translateY(40px) scale(0.5)" },
          { opacity: 1, transform: "translateY(-10px) scale(1)", offset: 0.3 },
          { opacity: 0, transform: "translateY(-70px) scale(1.2)" }
        ],
        { duration: 1800, easing: "ease-out" }
      );
      flakes.forEach(function (f) {
        var size = 10 + Math.random() * 14;
        var dx = (Math.random() - 0.35) * 300;
        var up = 70 + Math.random() * 90;
        f.style.width = f.style.height = size + "px";
        place(f, hx - size / 2, hy);
        f.animate(
          [
            { opacity: 0, transform: "translate(0,0)" },
            { opacity: 1, transform: "translate(" + dx * 0.5 + "px," + -up + "px)", offset: 0.35 },
            { opacity: 0.9, transform: "translate(" + dx * 0.8 + "px," + -up * 0.8 + "px)", offset: 0.55 },
            { opacity: 0, transform: "translate(" + dx + "px," + (hy * 0.6 - up * 0.2) + "px)" }
          ],
          { duration: 2400 + Math.random() * 800, easing: "ease-out" }
        );
      });
    }

    // Selena rolls a ball in from the left. The ball turns as it goes (one
    // turn per circumference travelled) and ends with its center at endX,
    // optionally climbing `climb` px up the pile over the last stretch.
    function roll(ballKey, d, endX, duration, climb) {
      var ball = rollBalls[ballKey];
      // Clear the previous roll's ball (it rides in the same mover).
      Object.keys(rollBalls).forEach(function (key) {
        hide(rollBalls[key]);
        rollBalls[key].getAnimations().forEach(function (a) {
          a.cancel();
        });
      });
      // Smaller balls ride further forward so they stay under her mittens
      // instead of between her legs.
      var ballCenter = PUSH_HANDS_X + d / 2 + (B - d) * 0.5;
      // Smaller balls sit lower than her mittens; she sinks into the snow
      // bank a little so her hands still meet them.
      var sink = Math.max(0, Math.min(28, PUSH_HANDS_Y - d + 4));
      place(ball, ballCenter - d / 2, 0, d);
      var start = -(ballCenter + d / 2) - 20;
      var end = endX - ballCenter;
      var turns = ((end - start) / (Math.PI * d)) * 360;
      show(push);
      show(ball);
      var stop = cycleFrames(pushFrames, 150);
      var easing = "cubic-bezier(.3,.05,.45,1)";
      push.animate(
        [{ transform: "translate(" + start + "px," + sink + "px)" }, { transform: "translate(" + end + "px," + sink + "px)" }],
        { duration: duration, easing: easing, fill: "forwards" }
      );
      ball.animate(
        climb
          ? [
              { transform: "translateY(0) rotate(0deg)" },
              { transform: "translateY(0) rotate(" + turns * 0.85 + "deg)", offset: 0.85 },
              { transform: "translateY(" + -climb + "px) rotate(" + turns + "deg)" }
            ]
          : [{ transform: "rotate(0deg)" }, { transform: "rotate(" + turns + "deg)" }],
        { duration: duration, easing: easing, fill: "forwards" }
      );
      return function done() {
        stop();
        hide(push);
      };
    }

    // A snowball travels from Selena's hands up onto the stack.
    function stack(el) {
      var dx = layout.liftLeft + LIFT_BALL.x - (parseFloat(el.style.left) + parseFloat(el.style.width) / 2);
      var dy = LIFT_BALL.y - (parseFloat(el.style.bottom) + parseFloat(el.dataset.h) / 2);
      show(el);
      el.animate(
        [
          { transform: "translate(" + dx + "px," + -dy + "px) scale(0.75)" },
          { transform: "translate(" + dx * 0.4 + "px," + (-dy * 0.4 - 70) + "px) scale(0.9)", offset: 0.55 },
          { transform: "translate(0,0) scale(1)" }
        ],
        { duration: 1100, easing: "ease-in-out" }
      );
    }

    function pop(el, from) {
      show(el);
      el.animate([{ transform: from }, { transform: "none" }], {
        duration: 450,
        easing: "cubic-bezier(.3,1.5,.5,1)"
      });
    }

    // One of the smaller balls: she rolls it in to her lifting spot, picks
    // it up and stacks it, then heads off for the next one (or, after the
    // last ball, stays put to decorate). Returns how long that takes.
    function fetchAndStack(t, ballKey, piece, puffHeight, staysAfter) {
      var ROLL_MS = 6000;
      var d = parseFloat(piece.style.width);
      at(t, function () {
        var done = roll(ballKey, d, layout.liftLeft + LIFT_BALL.x + 30, ROLL_MS, 0);
        at(ROLL_MS, function () {
          show(lift);
          done();
        });
      });
      at(t + ROLL_MS + 500, function () {
        stack(piece);
      });
      at(t + ROLL_MS + 1600, function () {
        puffAt(layout.sx, PILE_LIFT + puffHeight, B * 0.9);
        if (!staysAfter) hide(lift);
      });
      return ROLL_MS + 2000;
    }

    function play(done) {
      measure();
      show(pile);
      var ROLL_BIG_MS = 8000;

      // Big ball: rolled up onto the pile, where it becomes the base.
      var doneBig = roll("big", B, layout.sx, ROLL_BIG_MS, PILE_LIFT);
      show(trot);
      var stopTrot = cycleFrames(trotFrames, 110);
      trot.animate(
        [{ transform: "translateX(" + (-PUSH_W - 300) + "px)" }, { transform: "translateX(" + layout.sitLeft + "px)" }],
        { duration: ROLL_BIG_MS + 2500, easing: "linear", fill: "forwards" }
      );
      at(ROLL_BIG_MS, function () {
        show(part.base);
        doneBig();
        puffAt(layout.sx, PILE_LIFT * 0.5, B * 1.3);
      });
      at(ROLL_BIG_MS + 2500, function () {
        stopTrot();
        show(sit);
        hide(trot);
      });

      // Middle and head: she goes back for each one.
      var t = ROLL_BIG_MS + 900;
      t += fetchAndStack(t, "middle", part.middle, B * 0.85);
      t += fetchAndStack(t, "head", part.head, B * 1.5, true);

      // Decorate while she scoops up a handful of snow.
      at(t, function () {
        show(scoop);
        hide(lift);
      });
      var steps = [
        ["armLeft", "translateX(30%) scale(0.3)"],
        ["armRight", "translateX(-30%) scale(0.3)"],
        ["buttons", "scale(0.2)"],
        ["face", "scale(0.2)"],
        ["nose", "scale(0.1)"],
        ["scarf", "translateY(-25%) scale(0.85)"],
        ["hat", "translateY(-60%)"]
      ];
      steps.forEach(function (step, i) {
        at(t + 500 + i * 420, function () {
          pop(part[step[0]], step[1]);
        });
      });
      t += 500 + steps.length * 420 + 500;

      // Celebrate: up she gets and tosses the snow, twice.
      at(t, function () {
        hide(scoop);
        show(celebrate);
        snowToss();
      });
      at(t + 1500, snowToss);
      at(t + 2000 + HOLD_MS, function () {
        world.classList.add("is-resetting");
      });
      at(t + 3000 + HOLD_MS, function () {
        reset();
        done();
      });
    }

    function reset() {
      timers.forEach(clearTimeout);
      cycles.forEach(clearInterval);
      timers = [];
      cycles = [];
      [].forEach.call(world.querySelectorAll(".seasonal-scene-mover, .seasonal-scene-ball"), function (el) {
        el.getAnimations().forEach(function (a) {
          a.cancel();
        });
      });
      [].forEach.call(world.querySelectorAll(".is-on"), hide);
      world.classList.remove("is-resetting");
    }

    // Only start a cycle when the stage is on screen, the tab is visible,
    // and decorations are on; a cycle already running just finishes.
    var visible = false;
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(
        function (entries) {
          visible = entries[0].isIntersecting;
        },
        { threshold: 0.35 }
      ).observe(stage);
    } else {
      visible = true;
    }
    function canPlay() {
      return visible && !document.hidden && !document.documentElement.classList.contains("seasonal-decor-off");
    }
    function loop() {
      if (!canPlay()) {
        setTimeout(loop, 800);
        return;
      }
      play(loop);
    }

    Promise.all(pending).then(function () {
      measure();
      window.addEventListener("resize", function () {
        var k = stage.clientHeight / WORLD_H;
        world.style.transform = "scale(" + k + ")";
      });
      if (reducedMotion || layout.compact) {
        finishedScene();
        if (!reducedMotion) {
          setInterval(function () {
            if (canPlay()) snowToss();
          }, 8000);
        }
        return;
      }
      loop();
    });
  }

  // Snow-covered version of the homepage hero art, swapped in for the season
  // (same size and framing as the original, so it floats exactly the same).
  if (decor.heroSnow) {
    var heroImg = document.querySelector(".hero-art img");
    if (heroImg) {
      var heroPlainSrc = heroImg.getAttribute("src");
      var heroSnowSrc = "seasonal/" + activeKey + "/decor/" + decor.heroSnow + ".webp";
      var swapHero = function (off) {
        heroImg.src = off ? heroPlainSrc : heroSnowSrc;
      };
      decorListeners.push(swapHero);
      swapHero(decorOff);
    }
  }

  // Icicle lights hang from two of the seasonal cards (CSS-only, see
  // seasonal.css); the class just switches them on.
  if (decor.icicleCards) {
    document.documentElement.classList.add("seasonal-icicle-cards");
  }

  // Snow: a pool of soft dots and crystal flakes that drift down and get
  // re-randomized each time they finish. Skipped entirely for visitors who
  // ask for reduced motion (the site's blanket rule would otherwise make
  // them flicker through instantly).
  if (
    decor.snow &&
    decor.snow.length &&
    !(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches)
  ) {
    var SNOW_POOL_SIZE = window.innerWidth < 600 ? 18 : 38;
    var SNOW_CRYSTAL_SHARE = 0.35;

    function randomizeFlake(el) {
      var crystal = el.tagName === "IMG";
      var size = crystal ? 12 + Math.random() * 10 : 5 + Math.random() * 7;
      el.style.width = size + "px";
      el.style.height = size + "px";
      el.style.left = Math.random() * 100 + "vw";
      el.style.opacity = (0.55 + Math.random() * 0.4).toFixed(2);
      el.style.setProperty("--snow-duration", 10 + Math.random() * 9 + "s");
      el.style.setProperty("--snow-delay", Math.random() * 10 + "s");
      el.style.setProperty("--snow-drift", (Math.random() < 0.5 ? -1 : 1) * (15 + Math.random() * 35) + "px");
      el.style.setProperty("--snow-spin", crystal ? 90 + Math.random() * 180 + "deg" : "0deg");
      el.style.animation = "none";
      void el.offsetWidth;
      el.style.animation = "";
    }

    for (var si = 0; si < SNOW_POOL_SIZE; si++) {
      var flake;
      if (si < SNOW_POOL_SIZE * SNOW_CRYSTAL_SHARE) {
        flake = document.createElement("img");
        flake.alt = "";
        flake.src = "seasonal/" + activeKey + "/decor/" + decor.snow[si % decor.snow.length] + ".svg";
      } else {
        flake = document.createElement("span");
      }
      flake.className = "seasonal-snow";
      flake.setAttribute("aria-hidden", "true");
      randomizeFlake(flake);
      flake.addEventListener("animationend", function (e) {
        randomizeFlake(e.target);
      });
      document.body.appendChild(flake);
    }
  }

  if (decor.squirrel) {
    var SQUIRREL_SIZE = 70;
    var squirrelEl = document.createElement("img");
    squirrelEl.className = "seasonal-squirrel";
    squirrelEl.alt = "";
    squirrelEl.setAttribute("aria-hidden", "true");
    document.body.appendChild(squirrelEl);

    function setSquirrelPose(name) {
      squirrelEl.src = "seasonal/" + activeKey + "/decor/squirrel-" + name + ".webp";
    }

    // Picks an edge (left or right) of a currently-on-screen card to perch
    // on and peek from, using the matching peek-left/peek-right art; falls
    // back to a spot near the bottom if no card is visible. Coordinates are
    // document-absolute (rect + current scroll), matching the element being
    // position:absolute rather than fixed -- see the note on squirrelEl
    // below for why.
    function pickPerchPoint() {
      var cards = Array.prototype.slice.call(
        document.querySelectorAll(".card, .seasonal-card, .review-card")
      );
      var visible = cards.filter(function (el) {
        var r = el.getBoundingClientRect();
        return r.width > 0 && r.top < window.innerHeight && r.bottom > 0 && r.left < window.innerWidth && r.right > 0;
      });
      if (!visible.length) {
        return {
          x: window.scrollX + Math.random() * Math.max(window.innerWidth - SQUIRREL_SIZE, 0),
          y: window.scrollY + window.innerHeight - 60 - Math.random() * 180,
          peekPose: Math.random() < 0.5 ? "peek-left" : "peek-right",
        };
      }
      var card = visible[Math.floor(Math.random() * visible.length)];
      var r = card.getBoundingClientRect();
      var pageTop = window.scrollY + Math.max(r.top - SQUIRREL_SIZE * 0.4, 0);
      if (Math.random() < 0.5) {
        // peek-left's grip hangs off the art's own right edge -- line that
        // edge up with the card's right edge (a few px of overlap so it
        // reads as gripping on, not floating past it).
        return { x: window.scrollX + r.right - SQUIRREL_SIZE + 6, y: pageTop, peekPose: "peek-left" };
      }
      // peek-right's grip hangs off the art's own left edge -- line that up
      // with the card's left edge instead.
      return { x: window.scrollX + r.left - 6, y: pageTop, peekPose: "peek-right" };
    }

    function randomSideEntry() {
      var fromLeft = Math.random() < 0.5;
      var y = window.scrollY + window.innerHeight - 50 - Math.random() * 180;
      return { x: fromLeft ? window.scrollX - SQUIRREL_SIZE : window.scrollX + window.innerWidth + SQUIRREL_SIZE, y: y };
    }

    var squirrelX = 0;

    function moveTo(point, duration, cb) {
      setSquirrelPose(point.x >= squirrelX ? "run-right" : "run-left");
      squirrelX = point.x;
      squirrelEl.style.transition = "transform " + duration + "s ease-in-out";
      squirrelEl.style.transform = "translate(" + point.x + "px, " + point.y + "px)";
      var handled = false;
      function done(e) {
        if (e && e.propertyName !== "transform") return;
        if (handled) return;
        handled = true;
        squirrelEl.removeEventListener("transitionend", done);
        cb();
      }
      squirrelEl.addEventListener("transitionend", done);
      setTimeout(done, duration * 1000 + 300);
    }

    function scheduleSquirrel() {
      var delay = 15000 + Math.random() * 20000;
      setTimeout(runSquirrelRoute, delay);
    }

    function runSquirrelRoute() {
      if (
        document.visibilityState !== "visible" ||
        decorOff ||
        document.documentElement.classList.contains("seasonal-decor-off")
      ) {
        scheduleSquirrel();
        return;
      }

      var entry = randomSideEntry();
      squirrelX = entry.x;
      setSquirrelPose(entry.x < 0 ? "run-right" : "run-left");
      squirrelEl.style.transition = "none";
      squirrelEl.style.opacity = "0";
      squirrelEl.style.transform = "translate(" + entry.x + "px, " + entry.y + "px)";
      void squirrelEl.offsetWidth;
      squirrelEl.style.transition = "opacity 0.3s ease";
      squirrelEl.style.opacity = "1";

      var perch = pickPerchPoint();
      var exit = randomSideEntry();
      var moveDuration = 2.6 + Math.random() * 1.8;

      moveTo(perch, moveDuration, function () {
        setSquirrelPose(perch.peekPose);
        setTimeout(function () {
          moveTo(exit, moveDuration, function () {
            squirrelEl.style.transition = "opacity 0.3s ease";
            squirrelEl.style.opacity = "0";
            scheduleSquirrel();
          });
        }, 2000 + Math.random() * 2000);
      });
    }

    scheduleSquirrel();
  }
})();
