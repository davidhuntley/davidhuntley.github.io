"use strict";
const assert = require("assert");
const KS = require("../engine.js");
const AI = require("../ai.js");

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
  } catch (err) {
    console.error("FAIL", name);
    console.error(err);
    process.exitCode = 1;
  }
}

function game(names, deck) {
  const g = KS.createGame({names: names, humans: [], seed: 1, deck: deck});
  KS.start(g);
  return g;
}

function play(g, actions) {
  actions.forEach(function (a) { KS.act(g, a); });
}

function counters(g) {
  return g.players.map(function (p) { return p.counters; });
}

test("deck is 54 cards, two of each ability and two plain, two jokers", function () {
  const deck = KS.freshDeck();
  assert.strictEqual(deck.length, 54);
  const tally = {};
  deck.forEach(function (c) {
    const key = c.rank + ":" + (c.ability || "plain");
    tally[key] = (tally[key] || 0) + 1;
  });
  KS.RANKS.forEach(function (rank) {
    const ab = Object.keys(KS.ABILITIES).map(function (k) { return KS.ABILITIES[k]; }).filter(function (a) { return a.rank === rank; })[0];
    assert.strictEqual(tally[rank + ":" + ab.id], 2, rank + " ability");
    assert.strictEqual(tally[rank + ":plain"], 2, rank + " plain");
  });
  assert.strictEqual(tally["JOKER:copycat"], 2);
});

test("copycat copies the right-hand number, not a late bloomer bonus, and loops count as 1", function () {
  const king = {card: {ability: null, rank: "K", asEight: false}, keptAllRound: true};
  const cat = {card: {ability: "copycat", rank: "JOKER", asEight: false}, keptAllRound: true};
  const late = {card: {ability: "lateBloomer", rank: "8", asEight: false}, keptAllRound: true};
  const eight = {card: {ability: "notToday", rank: "3", asEight: true}, keptAllRound: true};
  let players = [cat, king];
  let m = KS.copycatNumbers(players);
  assert.strictEqual(KS.effectiveNumber(players[0], m.get(0)), 13);
  players = [cat, cat];
  m = KS.copycatNumbers(players);
  assert.strictEqual(m.get(0), 1);
  assert.strictEqual(m.get(1), 1);
  players = [cat, late];
  m = KS.copycatNumbers(players);
  assert.strictEqual(KS.effectiveNumber(players[0], m.get(0)), 8);
  assert.strictEqual(KS.effectiveNumber(players[1], m.get(1)), 11);
  players = [cat, eight];
  m = KS.copycatNumbers(players);
  assert.strictEqual(m.get(0), 8);
  const five = {card: {ability: null, rank: "5", asEight: false}, keptAllRound: true};
  players = [cat, cat, five];
  m = KS.copycatNumbers(players);
  assert.strictEqual(m.get(0), 5);
  assert.strictEqual(m.get(1), 5);
});

test("lowest card loses one counter and ace beats a king", function () {
  const g = game(["Ann", "Bo", "Cy"], [
    {rank: "2"}, {rank: "K"}, {rank: "5"}, {rank: "A"}
  ]);
  assert.strictEqual(g.players[0].card.rank, "2");
  assert.strictEqual(g.players[2].card.rank, "5");
  assert.ok(KS.legal(g).indexOf("keep") >= 0);
  play(g, ["keep", "keep", "keep"]);
  assert.strictEqual(g.phase, "show");
  assert.deepStrictEqual(counters(g), [4, 5, 5]);
  assert.strictEqual(g.result.min, 2);
});

test("players tied for lowest all lose", function () {
  const g = game(["Ann", "Bo", "Cy"], [
    {rank: "3"}, {rank: "3"}, {rank: "A"}
  ]);
  play(g, ["keep", "keep", "keep"]);
  assert.deepStrictEqual(counters(g), [4, 4, 5]);
});

test("a crown blocks a trade and the holder may still give it away", function () {
  const g = game(["Ann", "Bo", "Cy"], [
    {rank: "4"}, {rank: "A", ability: "crown"}, {rank: "9"}
  ]);
  assert.ok(KS.legal(g).indexOf("trade") < 0);
  play(g, ["keep"]);
  assert.ok(KS.legal(g).indexOf("trade") >= 0);
  play(g, ["trade", "keep"]);
  assert.strictEqual(g.players[1].card.rank, "9");
  assert.strictEqual(g.players[2].card.ability, "crown");
  assert.deepStrictEqual(counters(g), [4, 5, 5]);
});

test("sneak trades past a crown", function () {
  const g = game(["Ann", "Bo", "Cy"], [
    {rank: "2", ability: "sneak"}, {rank: "A", ability: "crown"}, {rank: "4"}
  ]);
  assert.ok(KS.legal(g).indexOf("trade") >= 0);
  play(g, ["trade", "keep", "keep"]);
  assert.strictEqual(g.players[0].card.rank, "4");
  assert.strictEqual(g.players[1].card.ability, "crown");
  assert.strictEqual(g.players[2].card.ability, "sneak");
  assert.deepStrictEqual(counters(g), [5, 5, 4]);
});

test("not today refuses, becomes an 8, and sends the trader onward", function () {
  const g = game(["Ann", "Bo", "Cy"], [
    {rank: "2"}, {rank: "3", ability: "notToday"}, {rank: "K"}
  ]);
  play(g, ["trade"]);
  assert.strictEqual(g.phase, "reply");
  assert.strictEqual(KS.seatPlayer(g, g.reply.target).name, "Bo");
  play(g, ["refuse", "keep", "keep"]);
  assert.strictEqual(g.players[1].card.asEight, true);
  assert.strictEqual(g.players[0].card.rank, "K");
  assert.strictEqual(g.players[2].card.rank, "2");
  assert.strictEqual(g.result.values[1], 8);
  assert.deepStrictEqual(counters(g), [5, 5, 4]);
});

test("not today can accept the trade and stay a 3", function () {
  const g = game(["Ann", "Bo", "Cy"], [
    {rank: "K"}, {rank: "3", ability: "notToday"}, {rank: "Q"}
  ]);
  play(g, ["trade", "accept", "keep", "keep"]);
  assert.strictEqual(g.players[0].card.ability, "notToday");
  assert.strictEqual(g.players[0].card.asEight, false);
  assert.strictEqual(g.players[1].card.rank, "K");
  assert.deepStrictEqual(counters(g), [4, 5, 5]);
});

test("a refused trade fizzles when the next player is a crown and you lack sneak", function () {
  const g = game(["Ann", "Bo", "Cy"], [
    {rank: "2"}, {rank: "3", ability: "notToday"}, {rank: "A", ability: "crown"}
  ]);
  play(g, ["trade", "refuse", "keep", "keep"]);
  assert.strictEqual(g.players[0].card.rank, "2");
  assert.strictEqual(g.players[1].card.asEight, true);
  assert.deepStrictEqual(counters(g), [4, 5, 5]);
});

test("with two players not today fizzles the trade and becomes an 8", function () {
  const g = game(["Ann", "Bo"], [
    {rank: "2"}, {rank: "3", ability: "notToday"}
  ]);
  play(g, ["trade", "refuse", "keep"]);
  assert.strictEqual(g.players[0].card.rank, "2");
  assert.strictEqual(g.players[1].card.asEight, true);
  assert.deepStrictEqual(counters(g), [4, 5]);
});

test("sticky dealt to you can be passed, but sticky traded to you must be kept", function () {
  const g = game(["Ann", "Bo", "Cy"], [
    {rank: "6", ability: "sticky"}, {rank: "K"}, {rank: "9"}
  ]);
  assert.ok(KS.legal(g).indexOf("trade") >= 0);
  play(g, ["trade"]);
  assert.strictEqual(g.players[1].card.ability, "sticky");
  assert.strictEqual(g.players[1].stickyLocked, true);
  assert.deepStrictEqual(KS.legal(g), ["keep"]);
  play(g, ["keep", "keep"]);
  assert.strictEqual(g.players[0].card.rank, "K");
  assert.deepStrictEqual(counters(g), [5, 4, 5]);
});

test("the dealer cannot dump a sticky card into the deck", function () {
  const g = game(["Ann", "Bo"], [
    {rank: "6", ability: "sticky"}, {rank: "K"}, {rank: "2"}
  ]);
  play(g, ["trade"]);
  assert.strictEqual(g.players[1].stickyLocked, true);
  assert.deepStrictEqual(KS.legal(g), ["keep"]);
});

test("grudge hits the player who traded it, not the deck, and shield does not stop that hit", function () {
  const g = game(["Ann", "Bo", "Cy"], [
    {rank: "K"}, {rank: "4", ability: "grudge"}, {rank: "Q"}
  ]);
  play(g, ["trade", "keep", "keep"]);
  assert.strictEqual(g.players[0].card.ability, "grudge");
  assert.strictEqual(g.players[0].receivedFrom, 1);
  assert.deepStrictEqual(counters(g), [4, 4, 5]);

  const dealt = game(["Ann", "Bo", "Cy"], [
    {rank: "4", ability: "grudge"}, {rank: "K"}, {rank: "A"}
  ]);
  play(dealt, ["keep", "keep", "keep"]);
  assert.deepStrictEqual(counters(dealt), [4, 5, 5]);

  const shielded = game(["Ann", "Bo", "Cy"], [
    {rank: "Q", ability: "shield"}, {rank: "4", ability: "grudge"}, {rank: "K"}
  ]);
  play(shielded, ["trade", "keep", "keep"]);
  assert.strictEqual(shielded.players[0].card.ability, "grudge");
  assert.strictEqual(shielded.players[1].card.ability, "shield");
  assert.deepStrictEqual(counters(shielded), [4, 4, 5]);
});

test("shield cancels your own showdown loss, including double down", function () {
  const g = game(["Ann", "Bo", "Cy"], [
    {rank: "Q", ability: "shield"}, {rank: "K"}, {rank: "A"}
  ]);
  play(g, ["keep", "keep", "keep"]);
  assert.deepStrictEqual(counters(g), [5, 5, 5]);

  const dd = game(["Ann", "Bo", "Cy"], [
    {rank: "10", ability: "doubleDown"}, {rank: "K"}, {rank: "A"}
  ]);
  play(dd, ["keep", "keep", "keep"]);
  assert.deepStrictEqual(counters(dd), [3, 5, 5]);
});

test("lucky is safe only in a tie for lowest", function () {
  const tie = game(["Ann", "Bo", "Cy"], [
    {rank: "7", ability: "lucky"}, {rank: "7"}, {rank: "A"}
  ]);
  play(tie, ["keep", "keep", "keep"]);
  assert.deepStrictEqual(counters(tie), [5, 4, 5]);

  const sole = game(["Ann", "Bo", "Cy"], [
    {rank: "7", ability: "lucky"}, {rank: "K"}, {rank: "A"}
  ]);
  play(sole, ["keep", "keep", "keep"]);
  assert.deepStrictEqual(counters(sole), [4, 5, 5]);

  const all = game(["Ann", "Bo"], [
    {rank: "7", ability: "lucky"}, {rank: "7", ability: "lucky"}
  ]);
  play(all, ["keep", "keep"]);
  assert.deepStrictEqual(counters(all), [5, 5]);
  assert.ok(all.report.some(function (l) { return /nobody loses/i.test(l); }));
});

test("late bloomer gains +3 only when that card was kept all round", function () {
  const kept = game(["Ann", "Bo", "Cy"], [
    {rank: "8", ability: "lateBloomer"}, {rank: "10"}, {rank: "K"}
  ]);
  play(kept, ["keep", "keep", "keep"]);
  assert.strictEqual(kept.result.values[0], 11);
  assert.deepStrictEqual(counters(kept), [5, 4, 5]);

  const traded = game(["Ann", "Bo", "Cy"], [
    {rank: "8", ability: "lateBloomer"}, {rank: "K"}, {rank: "Q"}
  ]);
  play(traded, ["trade", "keep", "keep"]);
  assert.strictEqual(traded.players[1].card.ability, "lateBloomer");
  assert.strictEqual(traded.players[1].keptAllRound, false);
  assert.strictEqual(traded.result.values[1], 8);
  assert.deepStrictEqual(counters(traded), [5, 4, 5]);
});

test("gambler may draw once and must keep a second gambler", function () {
  const g = game(["Ann", "Bo", "Cy"], [
    {rank: "9", ability: "gambler"}, {rank: "K"}, {rank: "A"},
    {rank: "9", ability: "gambler"}, {rank: "2"}
  ]);
  play(g, ["keep", "keep", "keep"]);
  assert.strictEqual(g.phase, "gamble");
  assert.strictEqual(KS.seatPlayer(g, g.actorAt).name, "Ann");
  play(g, ["gamble"]);
  assert.strictEqual(g.phase, "show");
  assert.strictEqual(g.players[0].card.ability, "gambler");
  assert.strictEqual(g.players[0].card.noGamble, true);
  assert.deepStrictEqual(counters(g), [4, 5, 5]);
  assert.strictEqual(g.discard[0].rank, "9");
});

test("gambler who is not lowest stays, and a saving draw avoids the loss", function () {
  const stay = game(["Ann", "Bo", "Cy"], [
    {rank: "9", ability: "gambler"}, {rank: "2"}, {rank: "3"}, {rank: "A"}
  ]);
  play(stay, ["keep", "keep", "keep"]);
  assert.strictEqual(stay.phase, "gamble");
  assert.deepStrictEqual(KS.legal(stay), ["gamble", "stay"]);
  play(stay, ["stay"]);
  assert.deepStrictEqual(counters(stay), [5, 4, 5]);

  const draw = game(["Ann", "Bo", "Cy"], [
    {rank: "9", ability: "gambler"}, {rank: "K"}, {rank: "A"}, {rank: "Q"}
  ]);
  play(draw, ["keep", "keep", "keep", "gamble"]);
  assert.strictEqual(draw.players[0].card.rank, "Q");
  assert.deepStrictEqual(counters(draw), [4, 5, 5]);
});

test("double down gains 1 when highest, including a tie, but not when the whole table ties", function () {
  const high = game(["Ann", "Bo", "Cy"], [
    {rank: "10", ability: "doubleDown"}, {rank: "8"}, {rank: "7"}
  ]);
  play(high, ["keep", "keep", "keep"]);
  assert.deepStrictEqual(counters(high), [6, 5, 4]);

  const tiedHigh = game(["Ann", "Bo", "Cy"], [
    {rank: "10", ability: "doubleDown"}, {rank: "10"}, {rank: "4"}
  ]);
  play(tiedHigh, ["keep", "keep", "keep"]);
  assert.deepStrictEqual(counters(tiedHigh), [6, 5, 4]);

  const all = game(["Ann", "Bo"], [
    {rank: "10", ability: "doubleDown"}, {rank: "10"}
  ]);
  play(all, ["keep", "keep"]);
  assert.deepStrictEqual(counters(all), [3, 4]);
});

test("taxes collects only as the sole high card, and only counters actually paid", function () {
  const g = game(["Ann", "Bo", "Cy"], [
    {rank: "K", ability: "taxes"}, {rank: "2"}, {rank: "5"}
  ]);
  play(g, ["keep", "keep", "keep"]);
  assert.deepStrictEqual(counters(g), [6, 4, 5]);

  const tied = game(["Ann", "Bo", "Cy"], [
    {rank: "K", ability: "taxes"}, {rank: "K"}, {rank: "2"}
  ]);
  play(tied, ["keep", "keep", "keep"]);
  assert.deepStrictEqual(counters(tied), [5, 5, 4]);
  assert.ok(tied.report.some(function (l) { return /tied/i.test(l); }));

  const poor = game(["Ann", "Bo", "Cy"], [
    {rank: "K", ability: "taxes"}, {rank: "10", ability: "doubleDown"}, {rank: "J"}
  ]);
  poor.players[1].counters = 1;
  play(poor, ["keep", "keep", "keep"]);
  assert.strictEqual(poor.players[1].counters, 0);
  assert.strictEqual(poor.players[0].counters, 6);
});

test("bodyguard may take the right-hand player's showdown loss and does not chain", function () {
  const g = game(["Ann", "Bo", "Cy"], [
    {rank: "A"}, {rank: "2"}, {rank: "J", ability: "bodyguard"}
  ]);
  play(g, ["keep", "keep", "keep"]);
  assert.strictEqual(g.phase, "guard");
  assert.strictEqual(KS.seatPlayer(g, g.actorAt).name, "Cy");
  play(g, ["guard"]);
  assert.deepStrictEqual(counters(g), [5, 5, 4]);

  const no = game(["Ann", "Bo", "Cy"], [
    {rank: "A"}, {rank: "2"}, {rank: "J", ability: "bodyguard"}
  ]);
  play(no, ["keep", "keep", "keep", "decline"]);
  assert.deepStrictEqual(counters(no), [5, 4, 5]);
});

test("dealer swaps with the deck and the old card is out of the round", function () {
  const g = game(["Ann", "Bo"], [
    {rank: "K"}, {rank: "4"}, {rank: "A"}, {rank: "2"}
  ]);
  play(g, ["keep"]);
  assert.ok(KS.legal(g).indexOf("swap") >= 0);
  play(g, ["swap"]);
  assert.strictEqual(g.players[1].card.rank, "A");
  assert.strictEqual(g.discard[0].rank, "4");
  assert.strictEqual(g.players[1].receivedFrom, null);
  assert.deepStrictEqual(counters(g), [4, 5]);
});

test("the deal moves left and skips anyone already out", function () {
  const g = game(["Ann", "Bo", "Cy"], [
    {rank: "A"}, {rank: "K"}, {rank: "2"}
  ]);
  assert.strictEqual(g.dealer, 2);
  play(g, ["keep", "keep", "keep"]);
  g.players[0].counters = 0;
  play(g, ["next"]);
  assert.strictEqual(g.dealer, 1);
  assert.ok(g.seats.indexOf(0) < 0);
  assert.strictEqual(g.players[0].card, null);
});

test("the last player with counters wins, and a shared wipe is a draw", function () {
  const g = game(["Ann", "Bo"], [
    {rank: "2"}, {rank: "A"}
  ]);
  g.players[0].counters = 1;
  play(g, ["keep", "keep"]);
  assert.strictEqual(g.over, true);
  assert.strictEqual(g.winner, 1);
  assert.ok(g.report.some(function (l) { return /wins the kingdom/.test(l); }));

  const draw = game(["Ann", "Bo"], [
    {rank: "5"}, {rank: "5"}
  ]);
  draw.players[0].counters = 1;
  draw.players[1].counters = 1;
  play(draw, ["keep", "keep"]);
  assert.strictEqual(draw.winner, "draw");
  assert.ok(draw.players.every(function (p) { return p.counters === 0; }));
});

test("counters never drop below zero", function () {
  const g = game(["Ann", "Bo"], [
    {rank: "10", ability: "doubleDown"}, {rank: "A"}
  ]);
  g.players[0].counters = 1;
  play(g, ["keep", "keep"]);
  assert.strictEqual(g.players[0].counters, 0);
  assert.strictEqual(g.winner, 1);
});

test("peek does not end the turn, and an illegal action throws", function () {
  const g = game(["Ann", "Bo"], [
    {rank: "5", ability: "peek"}, {rank: "K"}
  ]);
  assert.ok(KS.legal(g).indexOf("peek") >= 0);
  play(g, ["peek"]);
  assert.strictEqual(g.phase, "turn");
  assert.strictEqual(g.peek.of, 1);
  assert.throws(function () { KS.act(g, "swap"); });
  play(g, ["keep", "keep"]);
  assert.strictEqual(g.phase, "show");
});

test("computer games finish with a winner or a draw and no negative counters", function () {
  for (let n = 2; n <= 6; n++) {
    for (let seed = 1; seed <= 8; seed++) {
      const names = [];
      for (let i = 0; i < n; i++) names.push("P" + i);
      const g = KS.createGame({names: names, humans: [], seed: seed * 17 + n});
      KS.start(g);
      let steps = 0;
      while (!g.over && steps++ < 8000) {
        const legal = KS.legal(g);
        const action = legal.indexOf("next") >= 0 ? "next" : AI.decide(g);
        if (legal.indexOf(action) < 0) {
          throw new Error("AI " + action + " not in " + legal.join(",") + " phase " + g.phase);
        }
        KS.act(g, action);
        g.players.forEach(function (p) {
          if (p.counters < 0) throw new Error("negative counters");
        });
      }
      assert.ok(g.over, "seed " + seed + " players " + n + " stuck in " + g.phase);
      g.players.forEach(function (p) { assert.ok(p.counters >= 0); });
      if (g.winner !== "draw") {
        const best = Math.max.apply(null, g.players.map(function (p) { return p.counters; }));
        assert.strictEqual(g.players[g.winner].counters, best);
        assert.ok(best > 0);
      }
    }
  }
});

if (process.exitCode) {
  console.error("Some tests failed");
} else {
  console.log(passed + " tests passed");
}
