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

test("deck is 54 cards with the v2 ability counts", function () {
  const deck = KS.freshDeck();
  assert.strictEqual(deck.length, 54);
  const tally = {};
  deck.forEach(function (c) {
    const key = c.rank + ":" + (c.ability || "plain");
    tally[key] = (tally[key] || 0) + 1;
  });
  Object.keys(KS.ABILITIES).forEach(function (k) {
    const a = KS.ABILITIES[k];
    assert.strictEqual(tally[a.rank + ":" + a.id], a.copies, a.name);
  });
  Object.keys(KS.PLAIN_COPIES).forEach(function (rank) {
    assert.strictEqual(tally[rank + ":plain"], KS.PLAIN_COPIES[rank], rank + " plain");
  });
  ["A", "2", "4", "6", "8", "10"].forEach(function (rank) {
    assert.strictEqual(tally[rank + ":plain"] || 0, 0, rank + " has no plain card");
  });
  assert.strictEqual(tally["JOKER:topsy"], 2);
  assert.ok(!deck.some(function (c) {
    return c.ability === "peek" || c.ability === "gambler" || c.ability === "doubleDown" || c.ability === "lateBloomer" || c.ability === "bodyguard";
  }));
});

test("copycat copies the right-hand number, a flipped Not Today, and a Joker as no number", function () {
  const king = {card: {ability: null, rank: "K", flipped: false}};
  const cat = {card: {ability: "copycat", rank: "J", flipped: false}};
  const eight = {card: {ability: "notToday", rank: "8", flipped: true}};
  const joker = {card: {ability: "topsy", rank: "JOKER", flipped: false}};
  const five = {card: {ability: null, rank: "5", flipped: false}};
  let players = [cat, king];
  let m = KS.copycatNumbers(players);
  assert.strictEqual(KS.effectiveNumber(players[0], m.get(0)), 13);
  players = [cat, cat];
  m = KS.copycatNumbers(players);
  assert.strictEqual(m.get(0), 1);
  assert.strictEqual(m.get(1), 1);
  players = [cat, eight];
  m = KS.copycatNumbers(players);
  assert.strictEqual(m.get(0), 11);
  players = [cat, joker];
  m = KS.copycatNumbers(players);
  assert.strictEqual(m.get(0), null);
  assert.strictEqual(KS.effectiveNumber(players[1], m.get(1)), null);
  players = [cat, cat, five];
  m = KS.copycatNumbers(players);
  assert.strictEqual(m.get(0), 5);
  assert.strictEqual(m.get(1), 5);
});

test("lowest card loses one counter and ace beats a king", function () {
  const g = game(["Ann", "Bo", "Cy"], [
    {rank: "2", ability: "sneak"}, {rank: "K"}, {rank: "5"}, {rank: "A", ability: "crown"}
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
    {rank: "3"}, {rank: "3"}, {rank: "A", ability: "crown"}
  ]);
  play(g, ["keep", "keep", "keep"]);
  assert.deepStrictEqual(counters(g), [4, 4, 5]);
});

test("a crown blocks a trade and the holder may still give it away", function () {
  const g = game(["Ann", "Bo", "Cy"], [
    {rank: "4", ability: "grudge"}, {rank: "A", ability: "crown"}, {rank: "9"}
  ]);
  assert.ok(KS.legal(g).indexOf("trade") < 0);
  assert.ok(KS.faceUp(g.players[1]));
  play(g, ["keep"]);
  assert.ok(KS.legal(g).indexOf("trade") >= 0);
  play(g, ["trade", "keep"]);
  assert.strictEqual(g.players[1].card.rank, "9");
  assert.strictEqual(g.players[2].card.ability, "crown");
  assert.deepStrictEqual(counters(g), [4, 5, 5]);
});

test("sneak trades past a crown", function () {
  const g = game(["Ann", "Bo", "Cy"], [
    {rank: "2", ability: "sneak"}, {rank: "A", ability: "crown"}, {rank: "4", ability: "grudge"}
  ]);
  assert.ok(KS.legal(g).indexOf("trade") >= 0);
  play(g, ["trade", "keep", "keep"]);
  assert.strictEqual(g.players[0].card.rank, "4");
  assert.strictEqual(g.players[1].card.ability, "crown");
  assert.strictEqual(g.players[2].card.ability, "sneak");
  assert.deepStrictEqual(counters(g), [5, 5, 4]);
});

test("not today refuses, counts as 11, and sends the trader onward", function () {
  const g = game(["Ann", "Bo", "Cy"], [
    {rank: "2", ability: "sneak"}, {rank: "8", ability: "notToday"}, {rank: "K"}
  ]);
  play(g, ["trade"]);
  assert.strictEqual(g.phase, "reply");
  assert.strictEqual(KS.seatPlayer(g, g.reply.target).name, "Bo");
  play(g, ["refuse", "keep", "keep"]);
  assert.strictEqual(g.players[1].card.flipped, true);
  assert.strictEqual(g.players[0].card.rank, "K");
  assert.strictEqual(g.players[2].card.rank, "2");
  assert.strictEqual(g.result.values[1], 11);
  assert.deepStrictEqual(counters(g), [5, 5, 4]);
});

test("not today can accept the trade and stay an 8", function () {
  const g = game(["Ann", "Bo", "Cy"], [
    {rank: "K"}, {rank: "8", ability: "notToday"}, {rank: "Q"}
  ]);
  play(g, ["trade", "accept", "keep", "keep"]);
  assert.strictEqual(g.players[0].card.ability, "notToday");
  assert.strictEqual(g.players[0].card.flipped, false);
  assert.strictEqual(g.players[1].card.rank, "K");
  assert.strictEqual(g.result.values[0], 8);
  assert.deepStrictEqual(counters(g), [4, 5, 5]);
});

test("a refused trade fizzles when the next player is a crown and you lack sneak", function () {
  const g = game(["Ann", "Bo", "Cy"], [
    {rank: "3"}, {rank: "8", ability: "notToday"}, {rank: "A", ability: "crown"}
  ]);
  play(g, ["trade", "refuse", "keep", "keep"]);
  assert.strictEqual(g.players[0].card.rank, "3");
  assert.strictEqual(g.players[1].card.flipped, true);
  assert.deepStrictEqual(counters(g), [4, 5, 5]);
});

test("with two players not today fizzles the trade and counts as 11", function () {
  const g = game(["Ann", "Bo"], [
    {rank: "2", ability: "sneak"}, {rank: "8", ability: "notToday"}
  ]);
  play(g, ["trade", "refuse", "keep"]);
  assert.strictEqual(g.players[0].card.rank, "2");
  assert.strictEqual(g.players[1].card.flipped, true);
  assert.strictEqual(g.result.values[1], 11);
  assert.deepStrictEqual(counters(g), [4, 5]);
});

test("a flipped not today stays 11 if it is traded later", function () {
  const g = game(["Ann", "Bo", "Cy"], [
    {rank: "3"}, {rank: "8", ability: "notToday"}, {rank: "K"}
  ]);
  play(g, ["trade", "refuse"]);
  assert.strictEqual(g.players[1].card.flipped, true);
  play(g, ["trade", "keep"]);
  assert.strictEqual(g.players[2].card.ability, "notToday");
  assert.strictEqual(g.players[2].card.flipped, true);
  assert.strictEqual(g.result.values[2], 11);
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
    {rank: "6", ability: "sticky"}, {rank: "K"}, {rank: "2", ability: "sneak"}
  ]);
  play(g, ["trade"]);
  assert.strictEqual(g.players[1].stickyLocked, true);
  assert.deepStrictEqual(KS.legal(g), ["keep"]);
});

test("grudge hits the player who traded it, and shield does not stop that hit", function () {
  const g = game(["Ann", "Bo", "Cy"], [
    {rank: "K"}, {rank: "4", ability: "grudge"}, {rank: "Q"}
  ]);
  play(g, ["trade", "keep", "keep"]);
  assert.strictEqual(g.players[0].card.ability, "grudge");
  assert.strictEqual(g.players[0].receivedFrom, 1);
  assert.deepStrictEqual(counters(g), [4, 4, 5]);

  const dealt = game(["Ann", "Bo", "Cy"], [
    {rank: "4", ability: "grudge"}, {rank: "K"}, {rank: "A", ability: "crown"}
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

test("shield cancels your own showdown loss after a guard declines", function () {
  const g = game(["Ann", "Bo", "Cy"], [
    {rank: "Q", ability: "shield"}, {rank: "K"}, {rank: "A", ability: "crown"}
  ]);
  play(g, ["keep", "keep", "keep"]);
  assert.deepStrictEqual(counters(g), [5, 5, 5]);
  assert.ok(g.report.some(function (l) { return /Shield/.test(l); }));
});

test("lucky trades with a chosen player and Not Today cannot refuse", function () {
  const g = game(["Ann", "Bo", "Cy"], [
    {rank: "7", ability: "lucky"}, {rank: "8", ability: "notToday"}, {rank: "K"}
  ]);
  const legal = KS.legal(g);
  assert.ok(legal.indexOf("trade@1") >= 0);
  assert.ok(legal.indexOf("trade@2") >= 0);
  assert.ok(legal.indexOf("trade") < 0);
  play(g, ["trade@1", "keep", "keep"]);
  assert.strictEqual(g.phase, "show");
  assert.strictEqual(g.players[0].card.ability, "notToday");
  assert.strictEqual(g.players[0].card.flipped, false);
  assert.strictEqual(g.players[1].card.ability, "lucky");
  assert.deepStrictEqual(counters(g), [5, 4, 5]);
});

test("lucky can take a king across the table, and a crown is not a target", function () {
  const g = game(["Ann", "Bo", "Cy"], [
    {rank: "7", ability: "lucky"}, {rank: "A", ability: "crown"}, {rank: "K", ability: "taxes"}
  ]);
  assert.ok(KS.legal(g).indexOf("trade@1") < 0);
  assert.ok(KS.legal(g).indexOf("trade@2") >= 0);
  play(g, ["trade@2", "keep", "keep"]);
  assert.strictEqual(g.players[0].card.ability, "taxes");
  assert.strictEqual(g.players[2].card.ability, "lucky");
  assert.deepStrictEqual(counters(g), [5, 5, 4]);
});

test("the other sevens are plain and a tie for lowest still loses", function () {
  const g = game(["Ann", "Bo", "Cy"], [
    {rank: "7"}, {rank: "7"}, {rank: "A", ability: "crown"}
  ]);
  assert.strictEqual(g.players[0].card.ability, null);
  play(g, ["keep", "keep", "keep"]);
  assert.deepStrictEqual(counters(g), [4, 4, 5]);
});

test("one joker makes the highest card lose, and the joker is safe", function () {
  const g = game(["Ann", "Bo", "Cy"], [
    {rank: "JOKER", ability: "topsy"}, {rank: "K"}, {rank: "2", ability: "sneak"}
  ]);
  play(g, ["keep", "keep", "keep"]);
  assert.strictEqual(g.result.topsy, true);
  assert.strictEqual(g.result.values[0], null);
  assert.deepStrictEqual(counters(g), [5, 4, 5]);
  assert.ok(g.report.some(function (l) { return /highest card loses/i.test(l); }));
});

test("two jokers cancel and the lowest numbered card loses", function () {
  const g = game(["Ann", "Bo", "Cy", "Dee"], [
    {rank: "JOKER", ability: "topsy"}, {rank: "JOKER", ability: "topsy"}, {rank: "3"}, {rank: "K"}
  ]);
  play(g, ["keep", "keep", "keep", "keep"]);
  assert.strictEqual(g.result.topsy, false);
  assert.strictEqual(g.result.jokers, 2);
  assert.deepStrictEqual(counters(g), [5, 5, 4, 5]);
  assert.ok(g.report.some(function (l) { return /cancel/i.test(l); }));
});

test("copycat becomes the number on the right, including a flipped 11", function () {
  const g = game(["Ann", "Bo", "Cy"], [
    {rank: "J", ability: "copycat"}, {rank: "5"}, {rank: "K"}
  ]);
  play(g, ["keep", "keep", "keep"]);
  assert.strictEqual(g.result.values[0], 13);
  assert.deepStrictEqual(counters(g), [5, 4, 5]);

  const flipped = game(["Ann", "Bo", "Cy"], [
    {rank: "J", ability: "copycat"}, {rank: "K"}, {rank: "8", ability: "notToday"}
  ]);
  flipped.players[2].card.flipped = true;
  play(flipped, ["keep", "keep", "keep"]);
  assert.strictEqual(flipped.result.values[0], 11);
  assert.strictEqual(flipped.result.values[2], 11);
  assert.deepStrictEqual(counters(flipped), [4, 5, 4]);
});

test("a copycat looking at a joker has no number and is safe", function () {
  const g = game(["Ann", "Bo", "Cy"], [
    {rank: "J", ability: "copycat"}, {rank: "4", ability: "grudge"}, {rank: "JOKER", ability: "topsy"}
  ]);
  play(g, ["keep", "keep", "keep"]);
  assert.strictEqual(g.result.values[0], null);
  assert.strictEqual(g.result.topsy, true);
  assert.deepStrictEqual(counters(g), [5, 4, 5]);
});

test("guard may take the right-hand loss and does not chain, and shield is after guard", function () {
  const g = game(["Ann", "Bo", "Cy"], [
    {rank: "A", ability: "crown"}, {rank: "2", ability: "sneak"}, {rank: "10", ability: "guard"}
  ]);
  play(g, ["keep", "keep", "keep"]);
  assert.strictEqual(g.phase, "guard");
  assert.strictEqual(KS.seatPlayer(g, g.actorAt).name, "Cy");
  play(g, ["guard"]);
  assert.deepStrictEqual(counters(g), [5, 5, 4]);

  const no = game(["Ann", "Bo", "Cy"], [
    {rank: "A", ability: "crown"}, {rank: "2", ability: "sneak"}, {rank: "10", ability: "guard"}
  ]);
  play(no, ["keep", "keep", "keep", "decline"]);
  assert.deepStrictEqual(counters(no), [5, 4, 5]);

});

test("with one joker, guard can take a shield's loss before shield would cancel it", function () {
  const taken = game(["Ann", "Bo", "Cy", "Dee"], [
    {rank: "10", ability: "guard"}, {rank: "9"}, {rank: "JOKER", ability: "topsy"}, {rank: "Q", ability: "shield"}
  ]);
  play(taken, ["keep", "keep", "keep", "keep"]);
  assert.strictEqual(taken.phase, "guard");
  assert.strictEqual(KS.seatPlayer(taken, taken.actorAt).name, "Ann");
  play(taken, ["guard"]);
  assert.deepStrictEqual(counters(taken), [4, 5, 5, 5]);

  const saved = game(["Ann", "Bo", "Cy", "Dee"], [
    {rank: "10", ability: "guard"}, {rank: "9"}, {rank: "JOKER", ability: "topsy"}, {rank: "Q", ability: "shield"}
  ]);
  play(saved, ["keep", "keep", "keep", "keep", "decline"]);
  assert.deepStrictEqual(counters(saved), [5, 5, 5, 5]);
  assert.ok(saved.report.some(function (l) { return /Shield/.test(l); }));
});

test("guard taking the hit does not stop grudge", function () {
  const g = game(["Ann", "Bo", "Cy"], [
    {rank: "4", ability: "grudge"}, {rank: "K"}, {rank: "10", ability: "guard"}
  ]);
  play(g, ["trade", "keep", "keep", "guard"]);
  assert.strictEqual(g.players[1].card.ability, "grudge");
  assert.deepStrictEqual(counters(g), [4, 5, 4]);
});

test("taxes collects only as the sole high card, and only counters actually paid", function () {
  const g = game(["Ann", "Bo", "Cy"], [
    {rank: "K", ability: "taxes"}, {rank: "2", ability: "sneak"}, {rank: "5"}
  ]);
  play(g, ["keep", "keep", "keep"]);
  assert.deepStrictEqual(counters(g), [6, 4, 5]);

  const tied = game(["Ann", "Bo", "Cy"], [
    {rank: "K", ability: "taxes"}, {rank: "K"}, {rank: "2", ability: "sneak"}
  ]);
  play(tied, ["keep", "keep", "keep"]);
  assert.deepStrictEqual(counters(tied), [5, 5, 4]);
  assert.ok(tied.report.some(function (l) { return /tied/i.test(l); }));

  const poor = game(["Ann", "Bo", "Cy"], [
    {rank: "K", ability: "taxes"}, {rank: "3"}, {rank: "J"}
  ]);
  poor.players[1].counters = 1;
  play(poor, ["keep", "keep", "keep"]);
  assert.strictEqual(poor.players[1].counters, 0);
  assert.strictEqual(poor.players[0].counters, 6);
});

test("under topsy-turvy the sole high card pays and then collects with taxes", function () {
  const g = game(["Ann", "Bo", "Cy"], [
    {rank: "K", ability: "taxes"}, {rank: "5"}, {rank: "JOKER", ability: "topsy"}
  ]);
  play(g, ["keep", "keep", "keep"]);
  assert.strictEqual(g.result.topsy, true);
  assert.deepStrictEqual(counters(g), [5, 5, 5]);
  assert.ok(g.report.some(function (l) { return /collects 1 with Taxes/.test(l); }));
});

test("dealer swaps with the deck and the old card is out of the round", function () {
  const g = game(["Ann", "Bo"], [
    {rank: "K"}, {rank: "4", ability: "grudge"}, {rank: "A", ability: "crown"}, {rank: "2", ability: "sneak"}
  ]);
  play(g, ["keep"]);
  assert.ok(KS.legal(g).indexOf("swap") >= 0);
  play(g, ["swap"]);
  assert.strictEqual(g.players[1].card.rank, "A");
  assert.strictEqual(g.discard[0].rank, "4");
  assert.strictEqual(g.players[1].receivedFrom, null);
  assert.deepStrictEqual(counters(g), [4, 5]);
});

test("a lucky dealer may trade with a player or swap with the deck", function () {
  const g = game(["Ann", "Bo"], [
    {rank: "K"}, {rank: "7", ability: "lucky"}, {rank: "3"}
  ]);
  const legal = KS.legal(g);
  assert.ok(legal.indexOf("keep") >= 0);
  play(g, ["keep"]);
  const dealer = KS.legal(g);
  assert.ok(dealer.indexOf("trade@0") >= 0);
  assert.ok(dealer.indexOf("swap") >= 0);
  play(g, ["trade@0"]);
  assert.strictEqual(g.players[1].card.rank, "K");
  assert.strictEqual(g.players[0].card.ability, "lucky");
});

test("the deal moves left and skips anyone already out", function () {
  const g = game(["Ann", "Bo", "Cy"], [
    {rank: "A", ability: "crown"}, {rank: "K"}, {rank: "2", ability: "sneak"}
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
    {rank: "2", ability: "sneak"}, {rank: "A", ability: "crown"}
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
    {rank: "3"}, {rank: "A", ability: "crown"}
  ]);
  g.players[0].counters = 1;
  play(g, ["keep", "keep"]);
  assert.strictEqual(g.players[0].counters, 0);
  assert.strictEqual(g.winner, 1);
});

test("an illegal action throws", function () {
  const g = game(["Ann", "Bo"], [
    {rank: "5"}, {rank: "K"}
  ]);
  assert.throws(function () { KS.act(g, "swap"); });
  assert.throws(function () { KS.act(g, "peek"); });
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
