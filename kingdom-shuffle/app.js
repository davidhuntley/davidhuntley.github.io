/* Kingdom Shuffle — table, prompts, and pass-and-play. */
(function () {
  "use strict";

  var AI_NAMES = ["Pip", "Mabel", "Otto", "Bramble", "Nell"];
  var mode = "ai";
  var opponents = 3;
  var humanCount = 4;
  var state = null;
  var ackKey = "";
  var step = 0;

  var ICONS = {
    crown: '<path d="M3 18h18L19 8l-4 4-3-6-3 6-4-4z"/>',
    sneak: '<path d="M4 10h16v5a6 6 0 0 1-6 6h-4a6 6 0 0 1-6-6z"/><circle cx="9" cy="12" r="1.2" fill="#fffdf8"/><circle cx="15" cy="12" r="1.2" fill="#fffdf8"/>',
    notToday: '<circle cx="12" cy="12" r="8"/><path d="M7 17L17 7" stroke="#fffdf8" stroke-width="2"/>',
    grudge: '<path d="M7 8l2 2M17 8l-2 2M8 16c1.5-2 6.5-2 8 0"/>',
    peek: '<path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="2.4" fill="#fffdf8"/>',
    sticky: '<path d="M8 9h8l-1 10H9z"/><path d="M9 9c0-3 6-3 6 0"/>',
    lucky: '<circle cx="12" cy="8" r="3"/><circle cx="8" cy="14" r="3"/><circle cx="16" cy="14" r="3"/>',
    lateBloomer: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="6" r="2"/><circle cx="17" cy="9" r="2"/><circle cx="17" cy="15" r="2"/><circle cx="12" cy="18" r="2"/><circle cx="7" cy="15" r="2"/><circle cx="7" cy="9" r="2"/>',
    gambler: '<rect x="5" y="5" width="14" height="14" rx="2"/><circle cx="9" cy="9" r="1.2" fill="#fffdf8"/><circle cx="15" cy="15" r="1.2" fill="#fffdf8"/><circle cx="12" cy="12" r="1.2" fill="#fffdf8"/>',
    doubleDown: '<path d="M6 6l12 12M18 6L6 18"/>',
    bodyguard: '<path d="M12 3l7 3v6c0 4.5-3 7-7 9-4-2-7-4.5-7-9V6z"/>',
    shield: '<path d="M12 3l7 3v6c0 4.5-3 7-7 9-4-2-7-4.5-7-9V6z"/>',
    taxes: '<path d="M8 10h8l1 8H7z"/><path d="M9 10V8a3 3 0 0 1 6 0v2"/>',
    copycat: '<circle cx="9" cy="12" r="5"/><circle cx="15" cy="12" r="5"/>'
  };

  function $(id) { return document.getElementById(id); }
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return ({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"})[c];
    });
  }
  function iconSvg(id) {
    var fill = (id === "grudge" || id === "doubleDown" || id === "peek") ? "none" : "currentColor";
    var stroke = fill === "none" ? ' stroke="currentColor" stroke-width="2" stroke-linecap="round"' : "";
    return '<svg viewBox="0 0 24 24" aria-hidden="true" fill="' + fill + '"' + stroke + '>' + (ICONS[id] || "") + "</svg>";
  }

  function shortRank(v) {
    if (v === 11) return "J";
    if (v === 12) return "Q";
    if (v === 13) return "K";
    if (v >= 14) return "A";
    return String(v);
  }
  function cornerText(card, value, reveal) {
    if (card.asEight) return "8";
    if (card.ability === "copycat") return (reveal && value != null) ? shortRank(value) : "★";
    return card.rank;
  }
  function cardLabel(card, value, reveal) {
    var ab = card.ability ? KS.ABILITIES[card.ability].name : "Plain";
    var rank = card.rank === "JOKER" ? "Joker" : card.rank;
    if (card.asEight) rank = "8";
    if (reveal && card.ability === "copycat" && value != null) rank = KS.rankWord(value);
    return rank + " " + ab;
  }
  function cardHTML(card, opts) {
    opts = opts || {};
    var size = opts.size || "";
    if (!card || opts.down) {
      return '<div class="card back ' + size + '" role="img" aria-label="Face-down card"></div>';
    }
    var ab = card.ability ? KS.ABILITIES[card.ability] : null;
    var corner = cornerText(card, opts.value, opts.reveal);
    var art = ab ? ab.art : KS.PLAIN_ART[card.rank];
    var long = String(corner).length > 1 ? " long" : "";
    var plus = (opts.reveal && card.ability === "lateBloomer" && opts.kept) ? '<span class="plus">+3</span>' : "";
    var banner = ab
      ? '<div class="banner" style="background:' + ab.color + '">' + escapeHtml(ab.name) + "</div><p class=\"rules\">" + escapeHtml(ab.text) + "</p>"
      : '<p class="plain-label">Plain</p>';
    var pip = ab ? '<span class="pip" style="background:' + ab.color + '">' + iconSvg(ab.id) + "</span>" : "";
    return '<div class="card ' + size + (ab ? " ability" : " plain") + '" style="--edge:' + (ab ? ab.color : "#e0b85a") + '" role="img" aria-label="' + escapeHtml(cardLabel(card, opts.value, opts.reveal)) + '">'
      + '<span class="rank tl' + long + '">' + escapeHtml(corner) + "</span>"
      + pip
      + '<img class="art" alt="" src="img/' + art + '.webp">'
      + banner
      + plus
      + '<span class="rank br' + long + '">' + escapeHtml(corner) + "</span>"
      + "</div>";
  }

  function humanPlayer() {
    for (var i = 0; i < state.players.length; i++) if (state.players[i].human) return state.players[i];
    return null;
  }
  function viewer() {
    if (!state) return null;
    if (state.mode === "ai") return humanPlayer();
    if (state.phase === "show" || state.phase === "gamble" || state.phase === "guard") return null;
    var at = KS.decisionAt(state);
    return at == null ? null : KS.seatPlayer(state, at);
  }
  function publiclyUp() {
    return state.phase === "show" || state.phase === "gamble" || state.phase === "guard";
  }
  function canSee(p) {
    if (!p.card) return false;
    if (publiclyUp()) return true;
    var v = viewer();
    if (v && p.id === v.id) return true;
    return KS.faceUp(p);
  }
  function decisionKey() {
    return state.round + "|" + state.phase + "|" + KS.decisionAt(state);
  }
  function needsPass() {
    return state.mode === "hotseat" && (state.phase === "turn" || state.phase === "reply");
  }
  function displayValue(seatAt) {
    if (seatAt < 0) return null;
    if (state.result && state.result.values) return state.result.values[seatAt];
    if (state.score && state.score.values && (state.phase === "guard" || state.phase === "show")) return state.score.values[seatAt];
    return null;
  }
  function coinsHTML(n) {
    var html = "";
    var show = Math.min(n, 8);
    if (n === 0) html = '<i class="coin empty"></i>';
    for (var i = 0; i < show; i++) html += '<i class="coin"></i>';
    return '<span class="purse" title="' + n + ' counters">' + html + "<b>" + n + "</b></span>";
  }

  function isSelf(p) {
    if (!p) return false;
    if (state.mode === "ai") return p.human;
    var v = viewer();
    return !!(v && v.id === p.id);
  }

  function statusText() {
    if (state.over) {
      if (state.winner === "draw") return "It is a draw.";
      var w = state.players[state.winner];
      return (state.mode === "ai" && w.human ? "You win" : w.name + " wins") + " the kingdom!";
    }
    if (state.phase === "show") return "The cards are up. Lowest number loses a counter.";
    var at = KS.decisionAt(state);
    var p = KS.seatPlayer(state, at);
    var self = isSelf(p);
    if (state.phase === "reply") {
      var from = KS.seatPlayer(state, state.reply.from);
      return (self ? "Someone wants your card. " : p.name + ", ") + from.name
        + " wants to trade. Not Today turns this 3 into an 8 and sends them around you.";
    }
    if (state.phase === "gamble") {
      return self
        ? "Your Gambler can swap for the top deck card. You must keep the draw, higher or lower."
        : p.name + " may gamble the 9 for a new card, and must keep the draw.";
    }
    if (state.phase === "guard") {
      var rightAt = KS.rightAt(state, at);
      var right = KS.seatPlayer(state, rightAt);
      var loss = state.score.loss[rightAt];
      return (self ? "Bodyguard: " : p.name + " the Bodyguard. ")
        + right.name + " would lose " + loss + (loss === 1 ? " counter." : " counters.")
        + " Take the loss for them?";
    }
    if (p.stickyLocked) {
      return (self ? "Sticky was traded to you, so you have to keep it." : p.name + " is stuck with a Sticky card.");
    }
    if (at === state.dealerAt) {
      return self
        ? "You deal last. Keep your card, or swap it for the top card of the deck."
        : p.name + " deals, and may keep or swap with the deck.";
    }
    var preview = KS.firstTradeTarget(state, at);
    if (!preview.ok && preview.reason === "crown") {
      var crown = KS.seatPlayer(state, preview.at);
      return (self ? "You can't trade. " : p.name + " can't trade. ") + crown.name + "'s Crown is face up.";
    }
    if (preview.ok && preview.viaSneak) {
      var dest = KS.seatPlayer(state, preview.at);
      return (self ? "A Crown blocks the next seat. " : p.name + " has Sneak. ")
        + "Sneak can slip past to " + dest.name + ".";
    }
    if (preview.ok) {
      var left = KS.seatPlayer(state, preview.at);
      return self
        ? "Keep your card, or trade with " + left.name + " on your left."
        : p.name + " is choosing whether to keep or trade with " + left.name + ".";
    }
    return self ? "Your turn." : p.name + " is choosing.";
  }

  function peekNote() {
    if (!state.peek) return "";
    var peeker = state.players[state.peek.by];
    if (!isSelf(peeker)) return "";
    var other = state.players[state.peek.of];
    return '<div class="peekbox"><p>Only you can see this. ' + escapeHtml(other.name) + " has:</p>"
      + cardHTML(other.card, {size: "med", reveal: true, kept: other.keptAllRound}) + "</div>";
  }

  function heroHTML() {
    if (state.phase === "show" || state.over) {
      var title = state.over ? "Game over" : ("Round " + state.round);
      var items = (state.report || []).map(function (line) {
        return "<li>" + escapeHtml(line) + "</li>";
      }).join("");
      return '<div class="report"><h2>' + escapeHtml(title) + "</h2><ul>" + items + "</ul></div>";
    }
    var focus = null;
    var seatAt = -1;
    if (state.mode === "ai" && (state.phase === "turn" || state.phase === "reply")) {
      focus = humanPlayer();
      seatAt = state.seats.indexOf(focus.id);
    } else {
      seatAt = KS.decisionAt(state);
      focus = seatAt == null ? null : KS.seatPlayer(state, seatAt);
    }
    if (!focus || !focus.card || focus.counters <= 0 && seatAt < 0) return peekNote();
    var reveal = publiclyUp();
    var label = (state.mode === "ai" && focus.human) ? "Your card" : focus.name;
    return '<div class="hero-card"><div class="hero-label">' + escapeHtml(label) + "</div>"
      + cardHTML(focus.card, {
        size: "lg",
        reveal: reveal || canSee(focus),
        value: displayValue(seatAt),
        kept: focus.keptAllRound
      })
      + "</div>" + peekNote();
  }

  function seatHTML(p) {
    var seatAt = state.seats.indexOf(p.id);
    var acting = KS.decisionAt(state) === seatAt && state.phase !== "show";
    var dealer = state.dealer === p.id && p.counters > 0;
    var classes = "seat" + (acting ? " acting" : "") + (p.human && state.mode === "ai" ? " me" : "") + (p.counters <= 0 ? " out" : "");
    var meta = p.counters <= 0 ? "Out" : (dealer ? "Dealer" : (acting ? "Choosing" : ""));
    var card;
    if (!p.card) card = '<div class="card small" aria-hidden="true" style="visibility:hidden"></div>';
    else if (!canSee(p)) card = cardHTML(null, {down: true, size: state.phase === "show" ? "med" : "small"});
    else card = cardHTML(p.card, {
      size: state.phase === "show" ? "med" : "small",
      reveal: publiclyUp() || p.id === (viewer() && viewer().id),
      value: displayValue(seatAt),
      kept: p.keptAllRound
    });
    return '<div class="' + classes + '"><div class="who">' + escapeHtml(p.name) + '</div>'
      + coinsHTML(p.counters) + '<div class="meta">' + escapeHtml(meta) + "</div>" + card + "</div>";
  }

  function buttonFor(id) {
    var at = KS.decisionAt(state);
    var label = {
      peek: "Peek",
      keep: "Keep",
      trade: "Trade",
      swap: "Swap with the deck",
      refuse: "Not today",
      accept: "Allow the trade",
      gamble: "Draw a new card",
      stay: "Keep the Gambler",
      guard: "Take the loss",
      decline: "Let them lose",
      next: "Next round"
    }[id] || id;
    if (id === "trade") {
      var t = KS.firstTradeTarget(state, state.actorAt);
      var name = KS.seatPlayer(state, t.at).name;
      label = t.viaSneak ? ("Sneak past to " + name) : ("Trade with " + name);
    }
    if (id === "peek") label = "Peek at " + KS.seatPlayer(state, KS.leftAt(state, at)).name;
    var cls = (id === "keep" || id === "stay" || id === "decline" || id === "accept") ? "ghost" : "primary";
    return '<button type="button" class="' + cls + '" data-act="' + id + '">' + escapeHtml(label) + "</button>";
  }

  function render() {
    if (needsPass() && ackKey !== decisionKey()) {
      var who = KS.seatPlayer(state, KS.decisionAt(state));
      $("passName").textContent = who.name;
      $("passHint").textContent = "Round " + state.round + " · " + who.counters + " counters";
      $("table").hidden = true;
      $("setup").hidden = true;
      $("pass").hidden = false;
      return;
    }
    $("pass").hidden = true;
    $("setup").hidden = true;
    $("table").hidden = false;
    var dealer = state.players[state.dealer];
    $("roundLabel").textContent = "Round " + state.round + (dealer ? " · " + dealer.name + " deals" : "");
    $("deckLabel").textContent = state.deck.length + " in the deck";
    $("seats").innerHTML = state.players.map(seatHTML).join("");
    var status = statusText();
    var me = state.mode === "ai" ? humanPlayer() : null;
    if (me && me.counters <= 0 && !state.over) status = "You're out of counters. " + status;
    if (state.peek && isSelf(state.players[state.peek.by])) {
      var other = state.players[state.peek.of];
      status += " You peeked: " + other.name + " has " + cardLabel(other.card, null, true) + ".";
    }
    $("status").textContent = status;
    $("hero").innerHTML = heroHTML();
    var legal = KS.legal(state);
    var html = legal.map(buttonFor).join("");
    if (state.over) {
      html = '<button type="button" class="primary" data-act="again">Play again</button>'
        + '<button type="button" class="ghost" data-act="setup">Change players</button>';
    }
    $("actions").innerHTML = html;
    var log = $("log");
    log.innerHTML = state.log.map(function (line) { return "<li>" + escapeHtml(line) + "</li>"; }).join("");
    if (state.phase === "show") $("logWrap").open = true;
    schedule();
  }

  function aiTurn() {
    if (!state || state.over) return false;
    if (needsPass() && ackKey !== decisionKey()) return false;
    var at = KS.decisionAt(state);
    if (at == null) return false;
    return !KS.seatPlayer(state, at).human;
  }
  function schedule() {
    var token = ++step;
    if (!aiTurn()) return;
    setTimeout(function () {
      if (token !== step || !aiTurn()) return;
      KS.act(state, KS.aiDecide(state));
      render();
    }, 760);
  }

  function openRules() { $("rules").hidden = false; }
  function closeRules() { $("rules").hidden = true; }

  function fillNames() {
    var box = $("nameFields");
    var prev = [].map.call(box.querySelectorAll("input"), function (el) { return el.value; });
    box.innerHTML = "";
    for (var i = 0; i < humanCount; i++) {
      var lab = document.createElement("label");
      lab.textContent = "Player " + (i + 1);
      var input = document.createElement("input");
      input.maxLength = 16;
      input.value = prev[i] || ("Player " + (i + 1));
      lab.appendChild(input);
      box.appendChild(lab);
    }
  }

  function startMatch() {
    var names, humans;
    if (mode === "ai") {
      var you = ($("youName").value || "You").trim().slice(0, 16) || "You";
      names = [you].concat(AI_NAMES.slice(0, opponents));
      humans = [0];
    } else {
      names = [].map.call($("nameFields").querySelectorAll("input"), function (el, i) {
        return (el.value || ("Player " + (i + 1))).trim().slice(0, 16) || ("Player " + (i + 1));
      });
      humans = names.map(function (_, i) { return i; });
    }
    state = KS.createGame({
      names: names,
      humans: humans,
      mode: mode,
      seed: (Date.now() % 100000) + Math.floor(Math.random() * 997)
    });
    KS.start(state);
    ackKey = "";
    render();
  }

  $("modeSeg").addEventListener("click", function (e) {
    var btn = e.target.closest("[data-mode]");
    if (!btn) return;
    mode = btn.getAttribute("data-mode");
    [].forEach.call($("modeSeg").children, function (el) { el.classList.toggle("on", el === btn); });
    $("aiFields").hidden = mode !== "ai";
    $("hotFields").hidden = mode !== "hotseat";
    if (mode === "hotseat") fillNames();
  });
  $("aiCount").addEventListener("click", function (e) {
    var btn = e.target.closest("[data-n]");
    if (!btn) return;
    opponents = Number(btn.getAttribute("data-n"));
    [].forEach.call($("aiCount").children, function (el) { el.classList.toggle("on", el === btn); });
  });
  $("humanCount").addEventListener("click", function (e) {
    var btn = e.target.closest("[data-n]");
    if (!btn) return;
    humanCount = Number(btn.getAttribute("data-n"));
    [].forEach.call($("humanCount").children, function (el) { el.classList.toggle("on", el === btn); });
    fillNames();
  });
  $("startBtn").addEventListener("click", startMatch);
  $("howBtn").addEventListener("click", openRules);
  $("rulesBtn").addEventListener("click", openRules);
  $("rulesClose").addEventListener("click", closeRules);
  $("rules").addEventListener("click", function (e) { if (e.target === $("rules")) closeRules(); });
  $("newBtn").addEventListener("click", function () {
    step++;
    state = null;
    $("table").hidden = true;
    $("pass").hidden = true;
    $("setup").hidden = false;
  });
  $("passReady").addEventListener("click", function () {
    ackKey = decisionKey();
    render();
  });
  $("actions").addEventListener("click", function (e) {
    var btn = e.target.closest("[data-act]");
    if (!btn || !state) return;
    var act = btn.getAttribute("data-act");
    if (act === "again") { KS.start(state); ackKey = ""; render(); return; }
    if (act === "setup") { $("newBtn").click(); return; }
    KS.act(state, act);
    render();
  });

  fillNames();
})();
