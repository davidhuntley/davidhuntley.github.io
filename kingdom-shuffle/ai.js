/* Simple computer players for Kingdom Shuffle. */
(function (root, factory) {
  const api = factory(typeof module !== "undefined" && module.exports ? require("./engine.js") : root.KS);
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.KS.aiDecide = api.decide;
})(typeof globalThis !== "undefined" ? globalThis : this, function (KS) {
  "use strict";

  function keepValue(p) {
    const c = p.card;
    if (!c) return 0;
    if (c.ability === "topsy") return 16;
    if (c.flipped) return KS.NOT_TODAY_VALUE;
    if (c.ability === "copycat") return 9;
    return KS.RANK_VALUE[c.rank] || 0;
  }

  function takeValue(card) {
    if (!card) return 0;
    if (card.ability === "topsy") return 16;
    if (card.flipped) return KS.NOT_TODAY_VALUE;
    if (card.ability === "copycat") return 9;
    return KS.RANK_VALUE[card.rank] || 0;
  }

  function pick(state, list) {
    return list[Math.floor(state.rng() * list.length)];
  }

  function decideLucky(state, legal) {
    const me = KS.seatPlayer(state, state.actorAt);
    const mine = keepValue(me);
    const targets = legal.filter(function (a) { return a.indexOf("trade@") === 0; });
    let best = null;
    let bestV = mine;
    targets.forEach(function (a) {
      const at = Number(a.slice(6));
      const t = KS.seatPlayer(state, at);
      if (!KS.faceUp(t)) return;
      const v = takeValue(t.card);
      if (v > bestV) { bestV = v; best = a; }
    });
    if (best) return best;
    const hidden = targets.filter(function (a) {
      return !KS.faceUp(KS.seatPlayer(state, Number(a.slice(6))));
    });
    if (mine >= 12) return "keep";
    if (mine <= 8 && hidden.length) return pick(state, hidden);
    if (legal.indexOf("swap") >= 0 && mine <= 8) return "swap";
    if (hidden.length && state.rng() < 0.4) return pick(state, hidden);
    if (legal.indexOf("swap") >= 0 && state.rng() < 0.35) return "swap";
    return "keep";
  }

  function decideTurn(state, legal) {
    const me = KS.seatPlayer(state, state.actorAt);
    if (me.card && me.card.ability === "lucky") return decideLucky(state, legal);
    if (state.actorAt === state.dealerAt) {
      if (legal.indexOf("swap") < 0) return "keep";
      if (me.card.ability === "crown" || me.card.ability === "topsy") return "keep";
      const v = keepValue(me);
      if (v >= 12) return "keep";
      if (v <= 8) return "swap";
      return state.rng() < 0.35 ? "swap" : "keep";
    }
    if (legal.indexOf("trade") < 0) return "keep";
    if (me.card.ability === "crown" || me.card.ability === "topsy") return "keep";
    const mine = keepValue(me);
    const preview = KS.firstTradeTarget(state, state.actorAt);
    const target = KS.seatPlayer(state, preview.at);
    if (KS.faceUp(target)) return takeValue(target.card) > mine ? "trade" : "keep";
    if (mine >= 11) return "keep";
    if (mine <= 5) return "trade";
    if (mine <= 8) return state.rng() < 0.65 ? "trade" : "keep";
    return state.rng() < 0.3 ? "trade" : "keep";
  }

  function decideGuard(state) {
    if (state.seats.length <= 2) return "decline";
    const meAt = state.actorAt;
    const r = KS.rightAt(state, meAt);
    const them = KS.seatPlayer(state, r);
    if (them.card && them.card.ability === "shield") return "decline";
    const loss = state.score.loss[r];
    const me = KS.seatPlayer(state, meAt);
    if (me.counters - loss <= 0) return "decline";
    if (them.counters - loss <= 0) return "guard";
    if (me.counters >= 4 && them.counters <= 2 && loss === 1 && state.rng() < 0.45) return "guard";
    return "decline";
  }

  function decideReply(state) {
    const from = KS.seatPlayer(state, state.reply.from);
    if (KS.faceUp(from) && takeValue(from.card) > KS.NOT_TODAY_VALUE) return "accept";
    return "refuse";
  }

  function decide(state) {
    const legal = KS.legal(state);
    if (!legal.length) throw new Error("AI has no legal action in " + state.phase);
    if (state.phase === "reply") return decideReply(state);
    if (state.phase === "guard") return decideGuard(state);
    if (state.phase === "turn") return decideTurn(state, legal);
    return legal[0];
  }

  return {decide: decide, keepValue: keepValue};
});
