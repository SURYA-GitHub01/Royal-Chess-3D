import assert from 'node:assert/strict';
import { ChessRules } from '../src/chess/ChessRules.js';
import { computeBestMove } from '../src/chess/ChessAI.js';

// 1. Initial setup & Kingside castling + Undo
const rules = new ChessRules();
assert.equal(rules.getAllActivePieces().length, 32, 'Initial board must have 32 pieces');
assert.equal(rules.getTurn(), 'w');

for (const mv of [
  { from: 'e2', to: 'e4' },
  { from: 'e7', to: 'e5' },
  { from: 'g1', to: 'f3' },
  { from: 'b8', to: 'c6' },
  { from: 'f1', to: 'c4' },
  { from: 'f8', to: 'c5' },
]) {
  assert.ok(rules.makeMove(mv), `Move ${mv.from}->${mv.to} should succeed`);
}
const castleRes = rules.makeMove({ from: 'e1', to: 'g1' });
assert.ok(castleRes && castleRes.rookMove, 'Kingside castle must move rook too');
assert.equal(castleRes.rookMove.from, 'h1');
assert.equal(castleRes.rookMove.to, 'f1');
assert.equal(rules.getPieceAt('g1')?.type, 'k');
assert.equal(rules.getPieceAt('f1')?.type, 'r');

assert.ok(rules.undoLastMove());
assert.equal(rules.getPieceAt('e1')?.type, 'k');
assert.equal(rules.getPieceAt('h1')?.type, 'r');
assert.equal(rules.getPieceAt('g1'), null);

// 2. En passant capture & tray tracking
rules.reset('rnbqkbnr/ppp1pppp/8/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 2');
const epRes = rules.makeMove({ from: 'e5', to: 'd6' });
assert.ok(epRes && epRes.capturedRecord, 'En passant must capture d5 pawn');
assert.equal(epRes.capturedSquare, 'd5');
assert.equal(rules.getPieceAt('d5'), null);
assert.equal(rules.getPieceAt('d6')?.color, 'w');
assert.equal(rules.capturedPieces.length, 1);

// 3. Pawn promotion
rules.reset('4k3/P7/8/8/8/8/8/4K3 w - - 0 1');
assert.equal(rules.isPromotionMove('a7', 'a8'), true);
const promoRes = rules.makeMove({ from: 'a7', to: 'a8', promotion: 'q' });
assert.ok(promoRes && promoRes.promoted);
assert.equal(promoRes.newType, 'q');
assert.equal(rules.getPieceAt('a8')?.type, 'q');

// 4. AI tiers: Easy, Medium, Hard
const mate1Fen = '6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1';
for (const diff of ['easy', 'medium', 'hard']) {
  const t0 = performance.now();
  const res = computeBestMove(mate1Fen, diff);
  const ms = performance.now() - t0;
  assert.ok(res.move, `${diff} must return a move`);
  if (diff !== 'easy') {
    assert.equal(res.move.from, 'e1', `${diff} should find Re8#`);
    assert.equal(res.move.to, 'e8', `${diff} should play e8 mate`);
  }
  console.log(`AI [${diff}] mate-in-1 check: ${res.move.san} in ${ms.toFixed(1)}ms (${res.nodes} nodes)`);
}

// Hard AI must find forced mate-in-2 (1. Qe8+! Rxe8 2. Rxe8#)
const mate2Fen = '3r2k1/5ppp/8/8/8/8/4Q1PP/4R1K1 w - - 0 1';
const tHard = performance.now();
const hardRes = computeBestMove(mate2Fen, 'hard');
const hardMs = performance.now() - tHard;
assert.equal(hardRes.move.from, 'e2');
assert.equal(hardRes.move.to, 'e8', 'Hard AI must find Qe8+ forced mate-in-2');
console.log(`AI [hard] mate-in-2: ${hardRes.move.san} in ${hardMs.toFixed(1)}ms (${hardRes.nodes} nodes)`);

// Check mid-game opening response timings for all 3 levels
const midFen = 'r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4';
for (const diff of ['easy', 'medium', 'hard']) {
  const t0 = performance.now();
  const res = computeBestMove(midFen, diff);
  const ms = performance.now() - t0;
  assert.ok(res.move, `${diff} midgame move`);
  console.log(`AI [${diff}] midgame: ${res.move.san} in ${ms.toFixed(1)}ms (${res.nodes} nodes)`);
}

console.log('ALL CHESS RULES & AI TESTS PASSED!');
