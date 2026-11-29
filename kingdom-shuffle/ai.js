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
    if (c.asEight) return 8;
    if (c.ability === "copycat") return 9;
    let v = KS.RANK_VALUE[c.rank] || 0;
    if (c.ability === "lateBloomer" && p.keptAllRound) v += 3;
    return v;
  }

  function takeValue(card) {
    if (!card) return 0;
    if (card.asEight) return 8;
    if (card.ability === "copycat") return 9;
    return KS.RANK_VALUE[card.rank] || 0;
  }

  function valuesNow(state) {
    const players = KS.seated(state);
    const copies = KS.copycatNumbers(players);
    return players.map(function (p, i) { return KS.effectiveNumber(p, copies.get(i)); });
  }

  function decideTurn(state, legal) {
    const me = KS.seatPlayer(state, state.actorAt);
    if (legal.indexOf("peek") >= 0) return "peek";
    if (state.actorAt === state.dealerAt) {
      if (legal.indexOf("swap") < 0) return "keep";
      if (me.card.ability === "crown") return "keep";
      if (me.card.ability === "lateBloomer" && me.keptAllRound) return "keep";
      const v = keepValue(me);
      if (v >= 12) return "keep";
      if (v <= 8) return "swap";
      return state.rng() < 0.35 ? "swap" : "keep";
    }
    if (legal.indexOf("trade") < 0) return "keep";
    if (me.card.ability === "crown") return "keep";
    const mine = keepValue(me);
    if (me.card.ability === "lateBloomer" && me.keptAllRound) return "keep";
    const preview = KS.firstTradeTarget(state, state.actorAt);
    const target = KS.seatPlayer(state, preview.at);
    const left = KS.leftAt(state, state.actorAt);
    const known = KS.faceUp(target) || (me.peeked && preview.at === left);
    if (known) return takeValue(target.card) > mine ? "trade" : "keep";
    if (mine >= 11) return "keep";
    if (mine <= 5) return "trade";
    if (mine <= 7) return state.rng() < 0.65 ? "trade" : "keep";
    return state.rng() < 0.3 ? "trade" : "keep";
  }

  function decideGamble(state, legal) {
    if (legal.indexOf("gamble") < 0) return "stay";
    const vals = valuesNow(state);
    const mine = vals[state.actorAt];
    const min = Math.min.apply(null, vals);
    return mine === min ? "gamble" : "stay";
  }

  function decideGuard(state) {
    if (state.seats.length <= 2) return "decline";
    const meAt = state.actorAt;
    const r = KS.rightAt(state, meAt);
    const loss = state.score.loss[r];
    const me = KS.seatPlayer(state, meAt);
    const them = KS.seatPlayer(state, r);
    if (me.counters - loss <= 0) return "decline";
    if (them.counters - loss <= 0) return "guard";
    if (me.counters >= 4 && them.counters <= 2 && loss === 1 && state.rng() < 0.45) return "guard";
    return "decline";
  }

  function decide(state) {
    const legal = KS.legal(state);
    if (!legal.length) throw new Error("AI has no legal action in " + state.phase);
    if (state.phase === "reply") return "refuse";
    if (state.phase === "gamble") return decideGamble(state, legal);
    if (state.phase === "guard") return decideGuard(state);
    if (state.phase === "turn") return decideTurn(state, legal);
    return legal[0];
  }

  return {decide: decide, keepValue: keepValue};
});
