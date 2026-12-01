/* Kingdom Shuffle — rules engine (no DOM).
   House rulings are documented in the How to Play panel and implemented here.
   v2 lineup: Crown, Sneak, Grudge, Sticky, Lucky, Not Today, Guard,
   Copycat, Shield, Taxes, and Topsy-Turvy. */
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
    11:"Jack", 12:"Queen", 13:"King", 14:"Ace"
  };
  const ROUND_CAP = 30;
  const NOT_TODAY_VALUE = 11;

  const ABILITIES = {
    crown:    {id:"crown", rank:"A", copies:4, name:"Crown", art:"a-crown", color:"#e0a82e",
      text:"Face up. No one can trade with you."},
    sneak:    {id:"sneak", rank:"2", copies:4, name:"Sneak", art:"2-sneak", color:"#d4782a",
      text:"Trade past a Crown to the next player."},
    grudge:   {id:"grudge", rank:"4", copies:4, name:"Grudge", art:"4-grudge", color:"#8d5a32",
      text:"If you lose, whoever gave you this loses one too."},
    sticky:   {id:"sticky", rank:"6", copies:4, name:"Sticky", art:"6-sticky", color:"#e0a020",
      text:"If this was traded to you, you must keep it."},
    lucky:    {id:"lucky", rank:"7", copies:1, name:"Lucky", art:"7-lucky", color:"#6aaa2e",
      text:"Trade with any player. Only a Crown can stop it."},
    notToday: {id:"notToday", rank:"8", copies:4, name:"Not Today", art:"3-not", color:"#d23b3b",
      text:"Refuse a trade. Flip it up: it counts as 11."},
    guard:    {id:"guard", rank:"10", copies:4, name:"Guard", art:"j-guard", color:"#3e6faf",
      text:"You may take the loss for the player on your right."},
    copycat:  {id:"copycat", rank:"J", copies:2, name:"Copycat", art:"joker", color:"#8a45b0",
      text:"You become the number on your right."},
    shield:   {id:"shield", rank:"Q", copies:2, name:"Shield", art:"q-shield", color:"#2f5ed0",
      text:"If you lose, you do not lose a counter."},
    taxes:    {id:"taxes", rank:"K", copies:2, name:"Taxes", art:"k-taxes", color:"#2e8a45",
      text:"Sole high card: take the counters losers pay."},
    topsy:    {id:"topsy", rank:"JOKER", copies:2, name:"Topsy-Turvy", art:"topsy", color:"#6b3fa0",
      text:"Only Joker out? The highest card loses. You are safe."}
  };

  const PLAIN_ART = {2:"2", 3:"3", 4:"4", 5:"5", 6:"6", 7:"7", 8:"8", 9:"9", 10:"10", J:"j", Q:"q", K:"k", A:"a"};
  const PLAIN_COPIES = {3:4, 5:4, 7:3, 9:4, J:2, Q:2, K:2};

  let uid = 1;
  function makeCard(rank, ability) {
    return {uid: uid++, rank: rank, ability: ability || null, flipped: false};
  }

  function freshDeck() {
    const cards = [];
    function add(rank, ability, n) {
      for (let i = 0; i < n; i++) cards.push(makeCard(rank, ability));
    }
    Object.keys(ABILITIES).forEach(function (k) {
      const a = ABILITIES[k];
      add(a.rank, a.id, a.copies);
    });
    Object.keys(PLAIN_COPIES).forEach(function (rank) { add(rank, null, PLAIN_COPIES[rank]); });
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

  function rankWord(v) { return v == null ? "no number" : (RANK_WORD[v] || String(v)); }
  function isNumber(v) { return typeof v === "number"; }

  /* A number, or null when the card has no number (Joker, or a Copycat looking at one). */
  function ownNumber(p) {
    const c = p.card;
    if (!c || c.ability === "topsy" || c.ability === "copycat") return null;
    if (c.ability === "notToday" && c.flipped) return NOT_TODAY_VALUE;
    return RANK_VALUE[c.rank];
  }

  /** Players sit clockwise. Right is the previous seat.
      A circle of only Copycats counts as 1. A Copycat looking at a Joker has no number. */
  function copycatNumbers(players) {
    const n = players.length;
    const memo = new Map();
    function resolve(i, stack) {
      if (memo.has(i)) return memo.get(i);
      const c = players[i].card;
      if (!c || c.ability !== "copycat") {
        const v = ownNumber(players[i]);
        memo.set(i, v);
        return v;
      }
      if (stack.has(i)) return 1;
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
    if (p.card && p.card.ability === "copycat") return copied == null ? null : copied;
    return ownNumber(p);
  }

  function createGame(opts) {
    opts = opts || {};
    const names = opts.names && opts.names.length ? opts.names.slice() : ["You", "Pip", "Mabel"];
    const humans = new Set(opts.humans != null ? opts.humans : [0]);
    const players = names.map(function (name, i) {
      return {
        id: i, name: String(name || ("Player " + (i + 1))).slice(0, 16), human: humans.has(i),
        counters: 5, card: null, receivedFrom: null, stickyLocked: false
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
      guardQueue: [],
      score: null,
      report: [],
      log: [],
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
      takes: "take", lets: "let", is: "are", goes: "go", says: "say", guards: "guard", pays: "pay"
    };
    return "You " + phrase.replace(/\b(keeps|loses|trades|sneaks|swaps|takes|lets|is|goes|says|guards|pays)\b/g, function (w) {
      return second[w];
    });
  }

  function seatPlayer(state, seatAt) { return state.players[state.seats[seatAt]]; }
  function seated(state) { return state.seats.map(function (id) { return state.players[id]; }); }
  function leftAt(state, seatAt) { return (seatAt + 1) % state.seats.length; }
  function rightAt(state, seatAt) { return (seatAt - 1 + state.seats.length) % state.seats.length; }
  function showsCrown(p) { return !!(p.card && p.card.ability === "crown"); }
  function faceUp(p) { return showsCrown(p) || !!(p.card && p.card.flipped); }
  function holdsLucky(p) { return !!(p.card && p.card.ability === "lucky"); }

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
      p.stickyLocked = false;
    }
    state.deck = deck;
    state.score = null;
    state.result = null;
    state.report = [];
    state.pending = null;
    state.reply = null;
    state.actorAt = (state.dealerAt + 1) % n;
    state.phase = "turn";
    say(state, "Round " + state.round + ". " + seatPlayer(state, state.dealerAt).name + " deals.");
  }

  function decisionAt(state) {
    if (state.phase === "reply") return state.reply.target;
    if (state.phase === "turn" || state.phase === "guard") return state.actorAt;
    return null;
  }

  /** Where a normal trade from this seat would land, skipping Crowns when the trader has Sneak. */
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

  function luckyTargets(state, fromAt) {
    const from = seatPlayer(state, fromAt);
    if (!holdsLucky(from) || from.stickyLocked) return [];
    const targets = [];
    for (let at = 0; at < state.seats.length; at++) {
      if (at === fromAt) continue;
      if (showsCrown(seatPlayer(state, at))) continue;
      targets.push(at);
    }
    return targets;
  }

  function legal(state) {
    if (state.over || state.phase === "lobby") return [];
    if (state.phase === "show") return ["next"];
    if (state.phase === "reply") return ["refuse", "accept"];
    if (state.phase === "guard") return ["guard", "decline"];
    if (state.phase !== "turn") return [];
    const p = seatPlayer(state, state.actorAt);
    const acts = ["keep"];
    if (holdsLucky(p)) {
      luckyTargets(state, state.actorAt).forEach(function (at) { acts.push("trade@" + at); });
      if (state.actorAt === state.dealerAt && !p.stickyLocked && state.deck.length) acts.push("swap");
      return acts;
    }
    if (state.actorAt === state.dealerAt) {
      if (!p.stickyLocked && state.deck.length) acts.push("swap");
      return acts;
    }
    if (firstTradeTarget(state, state.actorAt).ok) acts.push("trade");
    return acts;
  }

  function act(state, action) {
    const ok = legal(state);
    if (ok.indexOf(action) < 0) {
      throw new Error("Illegal action " + action + " during " + state.phase + " [" + ok.join(",") + "]");
    }
    if (action === "next") { nextRound(state); return; }
    if (action === "keep") { doKeep(state); return; }
    if (action === "trade") { startTrade(state); return; }
    if (action.indexOf("trade@") === 0) { startLuckyTrade(state, Number(action.slice(6))); return; }
    if (action === "swap") { doDeckSwap(state); return; }
    if (action === "refuse" || action === "accept") { doReply(state, action); return; }
    if (action === "guard" || action === "decline") { doGuard(state, action === "guard"); return; }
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
    p.stickyLocked = top.ability === "sticky";
    say(state, who(p.name, "swaps with the top card of the deck."));
    finishTurn(state);
  }

  function startTrade(state) {
    state.pending = {from: state.actorAt, at: leftAt(state, state.actorAt), viaSneak: false};
    continueTrade(state);
  }

  function startLuckyTrade(state, targetAt) {
    const fromP = seatPlayer(state, state.actorAt);
    const target = seatPlayer(state, targetAt);
    if (showsCrown(target)) {
      say(state, target.name + "'s Crown stops the trade. " + who(fromP.name, "keeps."));
      finishTurn(state);
      return;
    }
    swapSeats(state, state.actorAt, targetAt, false);
    finishTurn(state);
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
      if (t.card && t.card.ability === "notToday" && !t.card.flipped) {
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
    target.card.flipped = true;
    say(state, who(target.name, "says Not Today!") + " The card counts as 11, and " + who(fromP.name, "goes around."));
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
    A.stickyLocked = !!(cb && cb.ability === "sticky");
    B.stickyLocked = !!(ca && ca.ability === "sticky");
    say(state, who(A.name, (viaSneak ? "sneaks a trade with " : "trades with ") + B.name + "."));
  }

  function finishTurn(state) {
    if (state.actorAt === state.dealerAt) { beginReveal(state); return; }
    state.actorAt = (state.actorAt + 1) % state.seats.length;
    state.phase = "turn";
  }

  function beginReveal(state) {
    say(state, "Everyone shows their card.");
    openScore(state);
  }

  /* Reveal order: Copycat, then Jokers, then the losers, then Guard.
     Shield, Grudge, and Taxes follow once every Guard has answered. */
  function openScore(state) {
    const players = seated(state);
    const copies = copycatNumbers(players);
    const values = players.map(function (p, i) { return effectiveNumber(p, copies.get(i)); });
    const n = players.length;
    const numbered = [];
    values.forEach(function (v, i) { if (isNumber(v)) numbered.push(i); });
    const jokers = players.filter(function (p) { return p.card && p.card.ability === "topsy"; }).length;
    const topsy = jokers === 1;
    let min = null, max = null;
    numbered.forEach(function (i) {
      if (min == null || values[i] < min) min = values[i];
      if (max == null || values[i] > max) max = values[i];
    });
    const mark = topsy ? max : min;
    const losers = numbered.filter(function (i) { return values[i] === mark; });
    const highest = numbered.filter(function (i) { return values[i] === max; });
    const loss = values.map(function () { return 0; });
    const lostShow = values.map(function () { return false; });
    losers.forEach(function (i) { lostShow[i] = true; loss[i] = 1; });
    state.score = {
      values: values,
      copied: players.map(function (_, i) { return copies.get(i); }),
      min: min, max: max, loss: loss, lostShow: lostShow,
      lowest: numbered.filter(function (i) { return values[i] === min; }),
      highest: highest,
      allTie: min != null && min === max,
      topsy: topsy, jokers: jokers,
      guarded: values.map(function () { return false; }),
      shielded: values.map(function () { return false; })
    };
    state.guardQueue = [];
    for (let i = 0; i < n; i++) {
      if (!players[i].card || players[i].card.ability !== "guard") continue;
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
      say(state, who(players[i].name, "guards " + players[r].name + "."));
    } else {
      say(state, who(players[i].name, "lets the loss stand."));
    }
    nextGuard(state);
  }

  function applyScore(state) {
    const players = seated(state);
    const s = state.score;
    const n = players.length;
    for (let i = 0; i < n; i++) {
      if (s.loss[i] > 0 && players[i].card && players[i].card.ability === "shield") {
        s.loss[i] = 0;
        s.shielded[i] = true;
      }
    }
    const grudge = players.map(function () { return 0; });
    for (let i = 0; i < n; i++) {
      const p = players[i];
      if (s.lostShow[i] && p.card && p.card.ability === "grudge" && p.receivedFrom != null) {
        const j = state.seats.indexOf(p.receivedFrom);
        if (j >= 0) grudge[j] += 1;
      }
    }
    const pay = players.map(function (_, i) { return s.loss[i] + grudge[i]; });
    let taxesAt = null;
    if (s.highest.length === 1 && players[s.highest[0]].card && players[s.highest[0]].card.ability === "taxes") {
      taxesAt = s.highest[0];
    }
    let pot = 0;
    const paid = [];
    for (let i = 0; i < n; i++) {
      const take = Math.min(players[i].counters, pay[i]);
      players[i].counters -= take;
      pot += take;
      paid.push(take);
    }
    if (taxesAt != null && pot > 0) players[taxesAt].counters += pot;

    const lines = [];
    if (s.jokers === 2) lines.push("Both Jokers are out, so they cancel. The lowest card loses.");
    else if (s.topsy) lines.push("One Joker is out, so the highest card loses.");
    if (s.min == null) {
      lines.push("Nobody has a number, so nobody loses.");
    } else {
      const whoLost = (s.topsy ? s.highest : s.lowest).map(function (i) { return players[i].name; });
      lines.push((s.topsy ? "Highest " : "Lowest ") + rankWord(s.topsy ? s.max : s.min) + ": " + whoLost.join(", ") + ".");
    }
    for (let i = 0; i < n; i++) {
      if (players[i].card && players[i].card.ability === "topsy") {
        lines.push(who(players[i].name, "holds a Joker, which has no number, and is safe."));
      } else if (players[i].card && players[i].card.ability === "copycat" && s.values[i] == null) {
        lines.push(who(players[i].name, "copies a Joker and has no number, so is safe."));
      }
      if (s.guarded[i]) lines.push(who(players[i].name, "is covered by a Guard."));
      const parts = [];
      if (s.shielded[i]) parts.push("keeps the counter (Shield)");
      if (paid[i] > 0 && grudge[i] === 0) parts.push("loses " + paid[i]);
      else if (s.loss[i] > 0 && grudge[i] > 0) parts.push("loses " + s.loss[i] + " and pays " + grudge[i] + " more for Grudge");
      else if (grudge[i] > 0) parts.push("pays " + grudge[i] + " (Grudge)");
      if (parts.length) lines.push(who(players[i].name, parts.join(", ")) + ".");
    }
    if (taxesAt != null) {
      lines.push(pot > 0
        ? (players[taxesAt].name + " collects " + pot + " with Taxes.")
        : (players[taxesAt].name + " has Taxes, but nobody paid."));
    } else if (s.highest.length > 1 && s.highest.some(function (i) { return players[i].card && players[i].card.ability === "taxes"; })) {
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
    state.result = {
      values: s.values.slice(), paid: paid, pot: pot, taxesAt: taxesAt,
      min: s.min, max: s.max, topsy: s.topsy, jokers: s.jokers
    };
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
    if (c.ability === "copycat") return value == null ? "Copycat (no number)" : ("Copycat (" + rankWord(value) + ")");
    if (c.ability === "topsy") return "Topsy-Turvy";
    if (c.flipped) return "Not Today (11)";
    const rank = c.rank === "JOKER" ? "Joker" : c.rank;
    return rank + " " + name;
  }

  return {
    RANKS: RANKS, RANK_VALUE: RANK_VALUE, ABILITIES: ABILITIES, PLAIN_ART: PLAIN_ART,
    PLAIN_COPIES: PLAIN_COPIES, ROUND_CAP: ROUND_CAP, NOT_TODAY_VALUE: NOT_TODAY_VALUE,
    freshDeck: freshDeck, makeRng: makeRng, makeCard: makeCard, rankWord: rankWord,
    copycatNumbers: copycatNumbers, effectiveNumber: effectiveNumber, ownNumber: ownNumber,
    createGame: createGame, start: start, act: act, legal: legal, setDeck: setDeck,
    seated: seated, leftAt: leftAt, rightAt: rightAt, faceUp: faceUp, showsCrown: showsCrown,
    holdsLucky: holdsLucky, luckyTargets: luckyTargets,
    decisionAt: decisionAt, firstTradeTarget: firstTradeTarget, describeHolding: describeHolding,
    seatPlayer: seatPlayer
  };
});
