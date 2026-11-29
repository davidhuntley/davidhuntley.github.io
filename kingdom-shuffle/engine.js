/* Kingdom Shuffle — rules engine (no DOM).
   House rulings are documented in the How to Play panel and implemented here. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.KS = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const RANKS = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"];
  const RANK_VALUE = {2:2, 3:3, 4:4, 5:5, 6:6, 7:7, 8:8, 9:9, 10:10, J:11, Q:12, K:13, A:14};
  const RANK_WORD = {
    1: "a blank", 2:"2", 3:"3", 4:"4", 5:"5", 6:"6", 7:"7", 8:"8", 9:"9", 10:"10",
    11:"Jack", 12:"Queen", 13:"King", 14:"Ace", 15:"Ace+1", 16:"Ace+2", 17:"Ace+3"
  };
  const ROUND_CAP = 30;

  const ABILITIES = {
    crown:       {id:"crown", rank:"A", name:"Crown", art:"a-crown", color:"#e0a82e",
      text:"Face up. No one can trade with you."},
    sneak:       {id:"sneak", rank:"2", name:"Sneak", art:"2-sneak", color:"#d4782a",
      text:"Trade past a Crown to the next player."},
    notToday:    {id:"notToday", rank:"3", name:"Not Today", art:"3-not", color:"#d23b3b",
      text:"Refuse a trade. This then counts as 8."},
    grudge:      {id:"grudge", rank:"4", name:"Grudge", art:"4-grudge", color:"#8d5a32",
      text:"If you lose, whoever gave you this loses one too."},
    peek:        {id:"peek", rank:"5", name:"Peek", art:"5-peek", color:"#1f8a94",
      text:"Secretly look at the card on your left."},
    sticky:      {id:"sticky", rank:"6", name:"Sticky", art:"6-sticky", color:"#e0a020",
      text:"If this was traded to you, you must keep it."},
    lucky:       {id:"lucky", rank:"7", name:"Lucky", art:"7-lucky", color:"#6aaa2e",
      text:"If you tie for lowest, you are safe."},
    lateBloomer: {id:"lateBloomer", rank:"8", name:"Late Bloomer", art:"8-late", color:"#e06a98",
      text:"Kept it all round without trading? +3."},
    gambler:     {id:"gambler", rank:"9", name:"Gambler", art:"9-gambler", color:"#8e3048",
      text:"At the reveal, you may draw and must keep it."},
    doubleDown:  {id:"doubleDown", rank:"10", name:"Double Down", art:"10-double", color:"#2f62b5",
      text:"Lowest: lose 2. Highest: gain 1."},
    bodyguard:   {id:"bodyguard", rank:"J", name:"Bodyguard", art:"j-guard", color:"#3e6faf",
      text:"You may take the loss for the player on your right."},
    shield:      {id:"shield", rank:"Q", name:"Shield", art:"q-shield", color:"#2f5ed0",
      text:"If you lose, you do not lose a counter."},
    taxes:       {id:"taxes", rank:"K", name:"Taxes", art:"k-taxes", color:"#2e8a45",
      text:"Sole high card: take the counters losers pay."},
    copycat:     {id:"copycat", rank:"JOKER", name:"Copycat", art:"joker", color:"#8a45b0",
      text:"You become the number on your right."}
  };

  const PLAIN_ART = {2:"2", 3:"3", 4:"4", 5:"5", 6:"6", 7:"7", 8:"8", 9:"9", 10:"10", J:"j", Q:"q", K:"k", A:"a"};

  let uid = 1;
  function makeCard(rank, ability) {
    return {uid: uid++, rank: rank, ability: ability || null, asEight: false, noGamble: false};
  }

  function freshDeck() {
    const cards = [];
    RANKS.forEach(function (rank) {
      const ab = Object.keys(ABILITIES).map(function (k) { return ABILITIES[k]; }).filter(function (a) { return a.rank === rank; })[0];
      cards.push(makeCard(rank, ab.id), makeCard(rank, ab.id), makeCard(rank, null), makeCard(rank, null));
    });
    cards.push(makeCard("JOKER", "copycat"), makeCard("JOKER", "copycat"));
    return cards;
  }

  function makeRng(seed) {
    if (seed == null) return Math.random;
    let s = (seed >>> 0) || 1;
    return function () {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function shuffle(list, rng) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function rankWord(v) { return RANK_WORD[v] || String(v); }

  function baseNumber(p) {
    const c = p.card;
    if (!c) return null;
    if (c.ability === "copycat") return null;
    if (c.asEight) return 8;
    return RANK_VALUE[c.rank];
  }

  /** players are clockwise. Right is the previous seat. A loop of Copycats counts as 1. */
  function copycatNumbers(players) {
    const n = players.length;
    const memo = new Map();
    function resolve(i, stack) {
      if (memo.has(i)) return memo.get(i);
      if (stack.has(i)) return 1;
      const b = baseNumber(players[i]);
      if (b != null) { memo.set(i, b); return b; }
      stack.add(i);
      const v = resolve((i - 1 + n) % n, stack);
      stack.delete(i);
      memo.set(i, v);
      return v;
    }
    for (let i = 0; i < n; i++) resolve(i, new Set());
    return memo;
  }

  function effectiveNumber(p, copied) {
    let v = p.card && p.card.ability === "copycat" ? copied : baseNumber(p);
    if (p.card && p.card.ability === "lateBloomer" && p.keptAllRound) v += 3;
    return v;
  }

  function createGame(opts) {
    opts = opts || {};
    const names = opts.names && opts.names.length ? opts.names.slice() : ["You", "Pip", "Mabel"];
    const humans = new Set(opts.humans != null ? opts.humans : [0]);
    const players = names.map(function (name, i) {
      return {
        id: i, name: String(name || ("Player " + (i + 1))).slice(0, 16), human: humans.has(i),
        counters: 5, card: null, receivedFrom: null, keptAllRound: true, stickyLocked: false, peeked: false
      };
    });
    return {
      players: players,
      rng: makeRng(opts.seed),
      mode: opts.mode || (humans.size === names.length ? "hotseat" : "ai"),
      round: 0,
      dealer: players.length - 1,
      seats: [],
      dealerAt: 0,
      actorAt: 0,
      phase: "lobby",
      deck: [],
      discard: [],
      pending: null,
      reply: null,
      gambleQueue: [],
      guardQueue: [],
      score: null,
      report: [],
      log: [],
      peek: null,
      over: false,
      winner: null,
      result: null,
      nextDeck: opts.deck ? opts.deck.map(function (c) { return makeCard(c.rank, c.ability || null); }) : null
    };
  }

  function say(state, msg) {
    state.log.push(msg);
    if (state.log.length > 80) state.log.shift();
  }

  /** "Pip keeps" / "You keep" so the default name reads naturally. */
  function who(name, phrase) {
    if (name !== "You") return name + " " + phrase;
    const second = {
      keeps: "keep", loses: "lose", trades: "trade", sneaks: "sneak", swaps: "swap",
      gambles: "gamble", stays: "stay", takes: "take", lets: "let", is: "are", goes: "go",
      says: "say", bodyguards: "bodyguard", pays: "pay"
    };
    return "You " + phrase.replace(/\b(keeps|loses|trades|sneaks|swaps|gambles|stays|takes|lets|is|goes|says)\b/g, function (w) {
      return second[w];
    });
  }

  function seatPlayer(state, seatAt) { return state.players[state.seats[seatAt]]; }
  function seated(state) { return state.seats.map(function (id) { return state.players[id]; }); }
  function leftAt(state, seatAt) { return (seatAt + 1) % state.seats.length; }
  function rightAt(state, seatAt) { return (seatAt - 1 + state.seats.length) % state.seats.length; }
  function showsCrown(p) { return !!(p.card && p.card.ability === "crown"); }
  function faceUp(p) { return showsCrown(p) || !!(p.card && p.card.asEight); }

  function setDeck(state, list) {
    state.nextDeck = list.map(function (c) { return makeCard(c.rank, c.ability || null); });
  }

  function advanceDealer(state) {
    const n = state.players.length;
    for (let k = 1; k <= n; k++) {
      const i = (state.dealer + k) % n;
      if (state.players[i].counters > 0) { state.dealer = i; return; }
    }
  }

  function start(state) {
    state.players.forEach(function (p) { p.counters = 5; p.card = null; });
    state.dealer = state.players.length - 1;
    state.round = 0;
    state.over = false;
    state.winner = null;
    state.log = [];
    state.report = [];
    state.result = null;
    beginRound(state);
  }

  function beginRound(state) {
    const live = state.players.filter(function (p) { return p.counters > 0; });
    if (live.length <= 1) {
      state.over = true;
      state.phase = "show";
      state.winner = live.length === 1 ? live[0].id : "draw";
      const line = live.length === 1 ? (live[0].name + " wins the kingdom!") : "It is a draw.";
      state.report = [line];
      say(state, line);
      return;
    }
    if (state.players[state.dealer].counters <= 0) advanceDealer(state);
    state.round += 1;
    state.seats = state.players.filter(function (p) { return p.counters > 0; }).map(function (p) { return p.id; });
    state.players.forEach(function (p) {
      if (state.seats.indexOf(p.id) < 0) p.card = null;
    });
    state.dealerAt = state.seats.indexOf(state.dealer);
    const n = state.seats.length;
    let deck;
    if (state.nextDeck && state.nextDeck.length) {
      deck = state.nextDeck.slice();
      state.nextDeck = null;
    } else {
      deck = shuffle(freshDeck(), state.rng);
    }
    state.discard = [];
    for (let k = 1; k <= n; k++) {
      const seatAt = (state.dealerAt + k) % n;
      const p = seatPlayer(state, seatAt);
      p.card = deck.shift();
      p.receivedFrom = null;
      p.keptAllRound = true;
      p.stickyLocked = false;
      p.peeked = false;
    }
    state.deck = deck;
    state.score = null;
    state.result = null;
    state.report = [];
    state.pending = null;
    state.reply = null;
    state.peek = null;
    state.actorAt = (state.dealerAt + 1) % n;
    state.phase = "turn";
    say(state, "Round " + state.round + ". " + seatPlayer(state, state.dealerAt).name + " deals.");
  }

  function decisionAt(state) {
    if (state.phase === "reply") return state.reply.target;
    if (state.phase === "turn" || state.phase === "gamble" || state.phase === "guard") return state.actorAt;
    return null;
  }

  /** Where a trade from this seat would land, skipping Crowns when the trader has Sneak. */
  function firstTradeTarget(state, fromAt) {
    const from = seatPlayer(state, fromAt);
    if (from.stickyLocked) return {ok: false, reason: "sticky"};
    const sneak = from.card && from.card.ability === "sneak";
    let at = leftAt(state, fromAt);
    let viaSneak = false;
    for (let hops = 0; hops < state.seats.length; hops++) {
      if (at === fromAt) return {ok: false, reason: "loop"};
      if (showsCrown(seatPlayer(state, at))) {
        if (sneak) { viaSneak = true; at = leftAt(state, at); continue; }
        return {ok: false, reason: "crown", at: at};
      }
      return {ok: true, at: at, viaSneak: viaSneak};
    }
    return {ok: false, reason: "loop"};
  }

  function legal(state) {
    if (state.over || state.phase === "lobby") return [];
    if (state.phase === "show") return ["next"];
    if (state.phase === "reply") return ["refuse", "accept"];
    if (state.phase === "gamble") return state.deck.length ? ["gamble", "stay"] : ["stay"];
    if (state.phase === "guard") return ["guard", "decline"];
    if (state.phase !== "turn") return [];
    const p = seatPlayer(state, state.actorAt);
    const acts = [];
    if (p.card && p.card.ability === "peek" && !p.peeked) acts.push("peek");
    if (state.actorAt === state.dealerAt) {
      acts.push("keep");
      if (!p.stickyLocked && state.deck.length) acts.push("swap");
      return acts;
    }
    acts.push("keep");
    if (firstTradeTarget(state, state.actorAt).ok) acts.push("trade");
    return acts;
  }

  function act(state, action) {
    const ok = legal(state);
    if (ok.indexOf(action) < 0) {
      throw new Error("Illegal action " + action + " during " + state.phase + " [" + ok.join(",") + "]");
    }
    if (action === "next") { nextRound(state); return; }
    if (action === "peek") { doPeek(state); return; }
    if (action === "keep") { doKeep(state); return; }
    if (action === "trade") { startTrade(state); return; }
    if (action === "swap") { doDeckSwap(state); return; }
    if (action === "refuse" || action === "accept") { doReply(state, action); return; }
    if (action === "gamble" || action === "stay") { doGamble(state, action); return; }
    if (action === "guard" || action === "decline") { doGuard(state, action === "guard"); return; }
  }

  function doPeek(state) {
    const p = seatPlayer(state, state.actorAt);
    const ofAt = leftAt(state, state.actorAt);
    const left = seatPlayer(state, ofAt);
    p.peeked = true;
    state.peek = {by: p.id, of: left.id};
    say(state, who(p.name, "takes a quiet look."));
  }

  function doKeep(state) {
    const p = seatPlayer(state, state.actorAt);
    const dealer = state.actorAt === state.dealerAt;
    say(state, who(p.name, dealer ? "keeps and leaves the deck alone." : "keeps."));
    finishTurn(state);
  }

  function doDeckSwap(state) {
    const p = seatPlayer(state, state.actorAt);
    const top = state.deck.shift();
    state.discard.push(p.card);
    p.card = top;
    p.receivedFrom = null;
    p.keptAllRound = false;
    p.stickyLocked = top.ability === "sticky";
    say(state, who(p.name, "swaps with the top card of the deck."));
    finishTurn(state);
  }

  function startTrade(state) {
    state.pending = {from: state.actorAt, at: leftAt(state, state.actorAt), viaSneak: false};
    continueTrade(state);
  }

  function continueTrade(state) {
    const pend = state.pending;
    const fromP = seatPlayer(state, pend.from);
    const sneak = !!(fromP.card && fromP.card.ability === "sneak");
    let guard = 0;
    while (pend.at !== pend.from && guard++ < 12) {
      const t = seatPlayer(state, pend.at);
      if (showsCrown(t)) {
        if (sneak) {
          pend.viaSneak = true;
          say(state, who(fromP.name, "sneaks past " + t.name + "'s Crown."));
          pend.at = leftAt(state, pend.at);
          continue;
        }
        say(state, t.name + "'s Crown stops the trade. " + who(fromP.name, "keeps."));
        state.pending = null;
        finishTurn(state);
        return;
      }
      if (t.card && t.card.ability === "notToday" && !t.card.asEight) {
        state.phase = "reply";
        state.reply = {from: pend.from, target: pend.at};
        return;
      }
      swapSeats(state, pend.from, pend.at, pend.viaSneak);
      state.pending = null;
      finishTurn(state);
      return;
    }
    say(state, "The trade comes all the way around and fizzles. " + who(fromP.name, "keeps."));
    state.pending = null;
    finishTurn(state);
  }

  function doReply(state, action) {
    const fromAt = state.reply.from;
    const targetAt = state.reply.target;
    const fromP = seatPlayer(state, fromAt);
    const target = seatPlayer(state, targetAt);
    state.reply = null;
    if (action === "accept") {
      const via = state.pending && state.pending.viaSneak;
      swapSeats(state, fromAt, targetAt, via);
      state.pending = null;
      finishTurn(state);
      return;
    }
    target.card.asEight = true;
    say(state, who(target.name, "says Not Today!") + " The card counts as an 8, and " + who(fromP.name, "goes around."));
    state.pending.at = leftAt(state, targetAt);
    continueTrade(state);
  }

  function swapSeats(state, aAt, bAt, viaSneak) {
    const A = seatPlayer(state, aAt);
    const B = seatPlayer(state, bAt);
    const ca = A.card, cb = B.card;
    A.card = cb;
    B.card = ca;
    A.receivedFrom = B.id;
    B.receivedFrom = A.id;
    A.keptAllRound = false;
    B.keptAllRound = false;
    A.stickyLocked = !!(cb && cb.ability === "sticky");
    B.stickyLocked = !!(ca && ca.ability === "sticky");
    say(state, who(A.name, (viaSneak ? "sneaks a trade with " : "trades with ") + B.name + "."));
  }

  function finishTurn(state) {
    state.peek = null;
    if (state.actorAt === state.dealerAt) { beginReveal(state); return; }
    state.actorAt = (state.actorAt + 1) % state.seats.length;
    state.phase = "turn";
  }

  function beginReveal(state) {
    say(state, "Everyone shows their card.");
    const n = state.seats.length;
    state.gambleQueue = [];
    for (let k = 1; k <= n; k++) {
      const at = (state.dealerAt + k) % n;
      const p = seatPlayer(state, at);
      if (p.card && p.card.ability === "gambler" && !p.card.noGamble) state.gambleQueue.push(at);
    }
    nextGamble(state);
  }

  function nextGamble(state) {
    while (state.gambleQueue.length) {
      const at = state.gambleQueue[0];
      const p = seatPlayer(state, at);
      if (p.card && p.card.ability === "gambler" && !p.card.noGamble && state.deck.length) {
        state.phase = "gamble";
        state.actorAt = at;
        return;
      }
      state.gambleQueue.shift();
    }
    openGuard(state);
  }

  function doGamble(state, action) {
    const at = state.gambleQueue.shift();
    const p = seatPlayer(state, at);
    if (action === "gamble") {
      const top = state.deck.shift();
      top.noGamble = true;
      state.discard.push(p.card);
      p.card = top;
      p.receivedFrom = null;
      p.keptAllRound = false;
      p.stickyLocked = false;
      say(state, who(p.name, "gambles and draws a new card."));
    } else {
      say(state, who(p.name, "stays with the Gambler."));
    }
    nextGamble(state);
  }

  function openGuard(state) {
    const players = seated(state);
    const copies = copycatNumbers(players);
    const values = players.map(function (p, i) { return effectiveNumber(p, copies.get(i)); });
    const min = Math.min.apply(null, values);
    const max = Math.max.apply(null, values);
    const n = players.length;
    const loss = values.map(function () { return 0; });
    const lostShow = values.map(function () { return false; });
    const luckySave = values.map(function () { return false; });
    const lowest = [], highest = [];
    values.forEach(function (v, i) {
      if (v === min) lowest.push(i);
      if (v === max) highest.push(i);
    });
    const tiedLow = lowest.length > 1;
    const allTie = min === max;
    lowest.forEach(function (i) {
      const p = players[i];
      if (p.card.ability === "lucky" && tiedLow) { luckySave[i] = true; return; }
      lostShow[i] = true;
      let amt = p.card.ability === "doubleDown" ? 2 : 1;
      if (p.card.ability === "shield") amt = 0;
      loss[i] = amt;
    });
    const gain = values.map(function () { return 0; });
    if (!allTie) {
      highest.forEach(function (i) {
        if (players[i].card.ability === "doubleDown") gain[i] = 1;
      });
    }
    state.score = {
      values: values, copied: players.map(function (_, i) { return copies.get(i); }),
      min: min, max: max, loss: loss, lostShow: lostShow, luckySave: luckySave,
      gain: gain, lowest: lowest, highest: highest, allTie: allTie,
      guarded: values.map(function () { return false; })
    };
    state.guardQueue = [];
    for (let i = 0; i < n; i++) {
      if (players[i].card.ability !== "bodyguard") continue;
      const r = (i - 1 + n) % n;
      if (loss[r] > 0) state.guardQueue.push(i);
    }
    nextGuard(state);
  }

  function nextGuard(state) {
    if (state.guardQueue.length) {
      state.phase = "guard";
      state.actorAt = state.guardQueue[0];
      return;
    }
    applyScore(state);
  }

  function doGuard(state, yes) {
    const i = state.guardQueue.shift();
    const players = seated(state);
    const n = players.length;
    const r = (i - 1 + n) % n;
    if (yes && state.score.loss[r] > 0 && !state.score.guarded[r]) {
      state.score.loss[i] += state.score.loss[r];
      state.score.loss[r] = 0;
      state.score.guarded[r] = true;
      say(state, who(players[i].name, "bodyguards " + players[r].name + "."));
    } else {
      say(state, who(players[i].name, "lets the loss stand."));
    }
    nextGuard(state);
  }

  function applyScore(state) {
    const players = seated(state);
    const s = state.score;
    const n = players.length;
    const grudge = players.map(function () { return 0; });
    for (let i = 0; i < n; i++) {
      const p = players[i];
      if (s.lostShow[i] && p.card.ability === "grudge" && p.receivedFrom != null) {
        const j = state.seats.indexOf(p.receivedFrom);
        if (j >= 0) grudge[j] += 1;
      }
    }
    const pay = players.map(function (_, i) { return s.loss[i] + grudge[i]; });
    let taxesAt = null;
    if (s.highest.length === 1 && players[s.highest[0]].card.ability === "taxes") taxesAt = s.highest[0];
    let pot = 0;
    const paid = [];
    for (let i = 0; i < n; i++) {
      const take = Math.min(players[i].counters, pay[i]);
      players[i].counters -= take;
      pot += take;
      paid.push(take);
      if (s.gain[i]) players[i].counters += s.gain[i];
    }
    if (taxesAt != null && pot > 0) players[taxesAt].counters += pot;

    const lines = [];
    lines.push("Lowest " + rankWord(s.min) + ": " + s.lowest.map(function (i) {
      return players[i].name;
    }).join(", ") + ".");
    s.luckySave.forEach(function (saved, i) {
      if (saved) lines.push(who(players[i].name, "is Lucky and safe in the tie."));
    });
    if (s.lowest.length && s.lowest.every(function (i) { return s.luckySave[i]; })) {
      lines.push("Every lowest card is Lucky, so nobody loses.");
    }
    for (let i = 0; i < n; i++) {
      if (s.guarded[i]) lines.push(who(players[i].name, "is covered by a Bodyguard."));
      const parts = [];
      if (s.lostShow[i] && players[i].card.ability === "shield" && !s.guarded[i]) parts.push("keeps the counter (Shield)");
      if (paid[i] > 0 && grudge[i] === 0) parts.push("loses " + paid[i]);
      else if (s.loss[i] > 0 && grudge[i] > 0) parts.push("loses " + s.loss[i] + " and pays " + grudge[i] + " more for Grudge");
      else if (grudge[i] > 0) parts.push("pays " + grudge[i] + " (Grudge)");
      if (s.gain[i]) parts.push("Double Down gains 1");
      if (parts.length) lines.push(who(players[i].name, parts.join(", ")) + ".");
    }
    if (taxesAt != null) {
      lines.push(pot > 0
        ? (players[taxesAt].name + " collects " + pot + " with Taxes.")
        : (players[taxesAt].name + " has Taxes, but nobody paid."));
    } else if (s.highest.length > 1 && s.highest.some(function (i) { return players[i].card.ability === "taxes"; })) {
      lines.push("Taxes does not collect, because the high card is tied.");
    }
    const outNow = players.filter(function (p) { return p.counters <= 0; }).map(function (p) { return p.name; });
    if (outNow.length === 1) lines.push(who(outNow[0], "is out."));
    else if (outNow.length) lines.push(outNow.join(" and ") + " are out.");

    const alive = state.players.filter(function (p) { return p.counters > 0; });
    if (alive.length === 1) {
      state.over = true;
      state.winner = alive[0].id;
      lines.push(alive[0].name === "You" ? "You win the kingdom!" : alive[0].name + " wins the kingdom!");
    } else if (alive.length === 0) {
      state.over = true;
      state.winner = "draw";
      lines.push("Everyone fell on the same reveal. It is a draw.");
    } else if (state.round >= ROUND_CAP) {
      const best = Math.max.apply(null, state.players.map(function (p) { return p.counters; }));
      const leaders = state.players.filter(function (p) { return p.counters === best; });
      state.over = true;
      if (leaders.length === 1) {
        state.winner = leaders[0].id;
        lines.push("After " + ROUND_CAP + " rounds, " + leaders[0].name + " has the most counters and wins.");
      } else {
        state.winner = "draw";
        lines.push("After " + ROUND_CAP + " rounds the leaders are tied. It is a draw.");
      }
    }
    state.report = lines;
    state.result = {values: s.values.slice(), paid: paid, gain: s.gain.slice(), pot: pot, taxesAt: taxesAt, min: s.min, max: s.max};
    lines.forEach(function (l) { say(state, l); });
    state.phase = "show";
  }

  function nextRound(state) {
    if (state.over) return;
    advanceDealer(state);
    beginRound(state);
  }

  function describeHolding(p, value) {
    const c = p.card;
    const name = c.ability ? ABILITIES[c.ability].name : "Plain";
    if (c.ability === "copycat") return "Copycat (" + rankWord(value) + ")";
    if (c.asEight) return "Not Today (8)";
    if (c.ability === "lateBloomer" && p.keptAllRound) return "Late Bloomer (8+3)";
    const rank = c.rank === "JOKER" ? "Joker" : c.rank;
    return rank + " " + name;
  }

  return {
    RANKS: RANKS, RANK_VALUE: RANK_VALUE, ABILITIES: ABILITIES, PLAIN_ART: PLAIN_ART, ROUND_CAP: ROUND_CAP,
    freshDeck: freshDeck, makeRng: makeRng, makeCard: makeCard, rankWord: rankWord,
    copycatNumbers: copycatNumbers, effectiveNumber: effectiveNumber, baseNumber: baseNumber,
    createGame: createGame, start: start, act: act, legal: legal, setDeck: setDeck,
    seated: seated, leftAt: leftAt, rightAt: rightAt, faceUp: faceUp, showsCrown: showsCrown,
    decisionAt: decisionAt, firstTradeTarget: firstTradeTarget, describeHolding: describeHolding,
    seatPlayer: seatPlayer
  };
});
