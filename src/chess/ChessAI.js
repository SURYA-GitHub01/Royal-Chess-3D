import { Chess } from 'chess.js';

const PIECE_VALUES_MG = { p: 82, n: 337, b: 365, r: 477, q: 1025, k: 0 };
const PIECE_VALUES_EG = { p: 94, n: 281, b: 297, r: 512, q: 936, k: 0 };

// PeSTO Midgame Piece-Square Tables (White perspective: row 0 = rank 8, row 7 = rank 1)
const MG_PST = {
  p: [
    0, 0, 0, 0, 0, 0, 0, 0,
    98, 134, 61, 95, 68, 126, 34, -11,
    -6, 7, 26, 31, 65, 56, 25, -20,
    -14, 13, 6, 21, 23, 12, 17, -23,
    -27, -2, -5, 12, 17, 6, 10, -25,
    -26, -4, -4, -10, 3, 3, 33, -12,
    -35, -1, -20, -23, -15, 24, 38, -22,
    0, 0, 0, 0, 0, 0, 0, 0,
  ],
  n: [
    -167, -89, -34, -49, 61, -97, -15, -107,
    -73, -41, 72, 36, 23, 62, 7, -17,
    -47, 60, 37, 65, 84, 129, 73, 44,
    -9, 17, 19, 53, 37, 69, 18, 22,
    -13, 4, 16, 13, 28, 19, 21, -8,
    -23, -9, 12, 10, 19, 17, 25, -16,
    -29, -53, -12, -3, -1, 18, -14, -19,
    -105, -21, -58, -33, -17, -28, -19, -23,
  ],
  b: [
    -29, 4, -82, -37, -25, -42, 7, -8,
    -26, 16, -18, -13, 30, 59, 18, -47,
    -16, 37, 43, 40, 35, 50, 37, -2,
    -4, 5, 19, 50, 37, 37, 7, -2,
    -6, 13, 13, 26, 34, 12, 10, 4,
    0, 15, 15, 15, 14, 27, 18, 10,
    4, 15, 16, 0, 7, 21, 33, 1,
    -33, -3, -14, -21, -13, -12, -39, -21,
  ],
  r: [
    32, 42, 32, 51, 63, 9, 31, 43,
    27, 32, 58, 62, 80, 67, 26, 44,
    -5, 19, 26, 36, 17, 45, 61, 16,
    -24, -11, 7, 26, 24, 35, -8, -20,
    -36, -26, -12, -1, 9, -7, 6, -23,
    -45, -25, -16, -17, 3, 0, -5, -33,
    -44, -16, -20, -9, -1, 11, -6, -71,
    -19, -13, 1, 17, 16, 7, -37, -26,
  ],
  q: [
    -28, 0, 29, 12, 59, 44, 43, 45,
    -24, -39, -5, 1, -16, 57, 28, 54,
    -13, -17, 7, 8, 29, 56, 47, 57,
    -27, -27, -16, -16, -1, 17, -2, 1,
    -9, -26, -9, -10, -2, -4, 3, -3,
    -14, 2, -11, -2, -5, 2, 14, 5,
    -35, -8, 11, 2, 8, 15, -3, 1,
    -1, -18, -9, 10, -15, -25, -31, -50,
  ],
  k: [
    -65, 23, 16, -15, -56, -34, 2, 13,
    29, -1, -20, -7, -8, -4, -38, -29,
    -9, 24, 2, -16, -20, 6, 22, -22,
    -17, -20, -12, -27, -30, -25, -14, -36,
    -49, -1, -27, -39, -46, -44, -33, -51,
    -14, -14, -22, -46, -44, -30, -15, -27,
    1, 7, -8, -64, -43, -16, 9, 8,
    -15, 36, 12, -54, 8, -28, 24, 14,
  ],
};

const EG_PST = {
  p: [
    0, 0, 0, 0, 0, 0, 0, 0,
    178, 173, 158, 134, 147, 132, 165, 187,
    94, 100, 85, 67, 56, 53, 82, 84,
    32, 24, 13, 5, -2, 4, 17, 17,
    13, 9, -3, -7, -7, -8, 3, -1,
    4, 7, -6, 1, 0, -5, -1, -8,
    13, 8, 8, 10, 13, 0, 2, -7,
    0, 0, 0, 0, 0, 0, 0, 0,
  ],
  n: [
    -58, -38, -13, -28, -31, -27, -63, -99,
    -25, -8, -25, -2, -9, -25, -24, -52,
    -24, -20, 10, 9, -1, -9, -19, -41,
    -17, 3, 22, 22, 22, 11, 8, -18,
    -18, -6, 16, 25, 16, 17, 4, -18,
    -23, -3, -1, 15, 10, -3, -20, -22,
    -42, -20, -10, -5, -2, -20, -23, -44,
    -29, -51, -23, -15, -22, -18, -50, -64,
  ],
  b: [
    -14, -21, -11, -8, -7, -9, -17, -24,
    -8, -4, 7, -12, -3, -13, -4, -14,
    2, -8, 0, -1, -2, 6, 0, 4,
    -3, 9, 12, 9, 14, 10, 3, 2,
    -6, 3, 13, 19, 7, 10, -3, -9,
    -12, -3, 8, 10, 13, 3, -7, -15,
    -14, -18, -7, -1, 4, -9, -15, -27,
    -23, -9, -23, -5, -9, -16, -5, -17,
  ],
  r: [
    13, 10, 18, 15, 12, 12, 8, 5,
    11, 13, 13, 11, -3, 3, 8, 3,
    7, 7, 7, 5, 4, -3, -5, -3,
    4, 3, 13, 1, 2, 1, -1, 2,
    3, 5, 8, 4, -5, -6, -8, -11,
    -4, 0, -5, -1, -7, -12, -8, -16,
    -6, -6, 0, 2, -9, -9, -11, -3,
    -9, 2, 3, -1, -5, -13, 4, -20,
  ],
  q: [
    -9, 22, 22, 27, 27, 19, 10, 20,
    -17, 20, 32, 41, 58, 25, 30, 0,
    -20, 6, 9, 49, 47, 35, 19, 9,
    3, 22, 24, 45, 57, 40, 57, 36,
    -18, 28, 19, 47, 31, 34, 39, 23,
    -16, -27, 15, 6, 9, 17, 10, 5,
    -22, -23, -30, -16, -16, -23, -36, -32,
    -33, -28, -22, -43, -5, -32, -20, -41,
  ],
  k: [
    -74, -35, -18, -18, -11, 15, 4, -17,
    -12, 17, 14, 17, 17, 38, 23, 11,
    10, 17, 23, 15, 20, 45, 44, 13,
    -8, 22, 24, 27, 26, 33, 26, 3,
    -18, -4, 21, 24, 27, 23, 9, -11,
    -19, -3, 11, 21, 23, 16, 7, -9,
    -27, -11, 4, 13, 14, 4, -5, -17,
    -53, -34, -21, -11, -28, -14, -24, -43,
  ],
};

const PHASE_WEIGHT = { p: 0, n: 1, b: 1, r: 2, q: 4, k: 0 };
const MATE_SCORE = 30000;
const MATE_BOUND = 29000;
const TT_EXACT = 0;
const TT_LOWER = 1;
const TT_UPPER = 2;

/**
 * Distinct, sharply calibrated difficulty tiers:
 * - Easy: Plays sensible developing moves and takes free captures, but misses deeper traps/tactics.
 * - Medium: Solid club player — punishes blunders cleanly, fair tactical challenge if you play well.
 * - Hard: Formidable tournament engine (TT + depth 4-5 + quiescence) — tough to beat without strong play.
 */
export const DIFFICULTY_PRESETS = {
  easy: { label: 'Easy', depth: 1, quiesceDepth: 1, noiseCp: 85, poolSize: 4, maxTimeMs: 300, useTT: false },
  medium: { label: 'Medium', depth: 2, quiesceDepth: 3, noiseCp: 14, poolSize: 2, maxTimeMs: 600, useTT: true },
  hard: { label: 'Hard', depth: 5, quiesceDepth: 5, noiseCp: 0, poolSize: 1, maxTimeMs: 1450, useTT: true },
};

export function evaluateStatic(chess) {
  const board = chess.board();
  let mgScore = 0;
  let egScore = 0;
  let gamePhase = 0;
  let whiteBishops = 0;
  let blackBishops = 0;

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const piece = board[r][c];
      if (!piece) continue;
      const type = piece.type;
      const isWhite = piece.color === 'w';
      const idx = isWhite ? r * 8 + c : (7 - r) * 8 + c;
      const mgVal = PIECE_VALUES_MG[type] + MG_PST[type][idx];
      const egVal = PIECE_VALUES_EG[type] + EG_PST[type][idx];
      gamePhase += PHASE_WEIGHT[type];

      if (type === 'b') {
        if (isWhite) whiteBishops++;
        else blackBishops++;
      }

      if (isWhite) {
        mgScore += mgVal;
        egScore += egVal;
      } else {
        mgScore -= mgVal;
        egScore -= egVal;
      }
    }
  }

  if (whiteBishops >= 2) {
    mgScore += 32;
    egScore += 48;
  }
  if (blackBishops >= 2) {
    mgScore -= 32;
    egScore -= 48;
  }

  const clampedPhase = Math.min(24, gamePhase);
  const mgWeight = clampedPhase / 24;
  const egWeight = 1 - mgWeight;
  const whiteEval = Math.round(mgScore * mgWeight + egScore * egWeight);
  return chess.turn() === 'w' ? whiteEval : -whiteEval;
}

function sameMove(a, b) {
  return a && b && a.from === b.from && a.to === b.to && (a.promotion || '') === (b.promotion || '');
}

function scoreMoveOrdering(move, ttBestMove, killerA, killerB) {
  if (sameMove(move, ttBestMove)) return 1000000;
  if (move.san.endsWith('#')) return 900000;
  let score = 0;
  if (move.captured) {
    const victim = PIECE_VALUES_MG[move.captured] || 100;
    const attacker = PIECE_VALUES_MG[move.piece] || 100;
    score += 100000 + victim * 10 - attacker;
  }
  if (move.promotion) {
    score += 90000 + (PIECE_VALUES_MG[move.promotion] || 0);
  }
  if (sameMove(move, killerA)) score += 8000;
  else if (sameMove(move, killerB)) score += 6000;
  if (move.san.endsWith('+')) score += 500;
  if (move.san === 'O-O' || move.san === 'O-O-O') score += 320;
  return score;
}

function orderMoves(moves, ttBestMove = null, killerA = null, killerB = null) {
  return moves.sort(
    (a, b) =>
      scoreMoveOrdering(b, ttBestMove, killerA, killerB) -
      scoreMoveOrdering(a, ttBestMove, killerA, killerB),
  );
}

function quiescence(chess, alpha, beta, qDepth, deadline, state) {
  state.nodes++;
  if ((state.nodes & 255) === 0 && performance.now() > deadline) {
    state.aborted = true;
    return 0;
  }

  if (chess.isInsufficientMaterial() || chess.isDrawByFiftyMoves() || chess.isThreefoldRepetition()) {
    return 0;
  }

  const standPat = evaluateStatic(chess);
  if (qDepth <= 0) return standPat;
  if (standPat >= beta) return beta;
  if (alpha < standPat) alpha = standPat;

  const allMoves = chess.moves({ verbose: true });
  if (allMoves.length === 0) {
    return chess.isCheck() ? -MATE_SCORE + 50 : 0;
  }

  const tacticalMoves = orderMoves(
    allMoves.filter((m) => m.captured || m.promotion),
  );

  for (const move of tacticalMoves) {
    chess.move(move);
    const score = -quiescence(chess, -beta, -alpha, qDepth - 1, deadline, state);
    chess.undo();
    if (state.aborted) return 0;
    if (score >= beta) return beta;
    if (score > alpha) alpha = score;
  }
  return alpha;
}

function toTTScore(score, ply) {
  if (score > MATE_BOUND) return score + ply;
  if (score < -MATE_BOUND) return score - ply;
  return score;
}

function fromTTScore(score, ply) {
  if (score > MATE_BOUND) return score - ply;
  if (score < -MATE_BOUND) return score + ply;
  return score;
}

function negamax(chess, depth, ply, alpha, beta, quiesceDepth, deadline, state) {
  state.nodes++;
  if ((state.nodes & 255) === 0 && performance.now() > deadline) {
    state.aborted = true;
    return 0;
  }

  if (chess.isInsufficientMaterial() || chess.isDrawByFiftyMoves() || chess.isThreefoldRepetition()) {
    return 0;
  }

  const origAlpha = alpha;
  let ttKey = null;
  let ttBest = null;

  if (state.tt) {
    ttKey = chess.hash();
    const entry = state.tt.get(ttKey);
    if (entry && entry.depth >= depth) {
      const ttScore = fromTTScore(entry.score, ply);
      if (entry.flag === TT_EXACT) return ttScore;
      if (entry.flag === TT_LOWER && ttScore > alpha) alpha = ttScore;
      else if (entry.flag === TT_UPPER && ttScore < beta) beta = ttScore;
      if (alpha >= beta) return ttScore;
    }
    if (entry) ttBest = entry.bestMove;
  }

  if (depth <= 0) {
    return quiescence(chess, alpha, beta, quiesceDepth, deadline, state);
  }

  const legalMoves = chess.moves({ verbose: true });
  if (legalMoves.length === 0) {
    return chess.isCheck() ? -MATE_SCORE + ply : 0;
  }

  const killers = state.killers[ply] || [null, null];
  const moves = orderMoves(legalMoves, ttBest, killers[0], killers[1]);

  let best = -Infinity;
  let bestMove = moves[0];

  for (const move of moves) {
    chess.move(move);
    const inCheckExt = depth === 1 && chess.isCheck() ? 1 : 0;
    const score = -negamax(
      chess,
      depth - 1 + inCheckExt,
      ply + 1,
      -beta,
      -alpha,
      quiesceDepth,
      deadline,
      state,
    );
    chess.undo();
    if (state.aborted) return 0;

    if (score > best) {
      best = score;
      bestMove = move;
    }
    if (score > alpha) alpha = score;
    if (alpha >= beta) {
      if (!move.captured && !move.promotion) {
        state.killers[ply] = [move, killers[0]];
      }
      break;
    }
  }

  if (state.tt && ttKey && state.tt.size < 45000) {
    let flag = TT_EXACT;
    if (best <= origAlpha) flag = TT_UPPER;
    else if (best >= beta) flag = TT_LOWER;
    state.tt.set(ttKey, {
      depth,
      score: toTTScore(best, ply),
      flag,
      bestMove: { from: bestMove.from, to: bestMove.to, promotion: bestMove.promotion },
    });
  }

  return best;
}

/**
 * Computes a calibrated move for the given FEN and difficulty ('easy' | 'medium' | 'hard').
 */
export function computeBestMove(fen, difficulty = 'medium') {
  const preset = DIFFICULTY_PRESETS[difficulty] || DIFFICULTY_PRESETS.medium;
  const chess = new Chess(fen);
  const legalMoves = chess.moves({ verbose: true });
  if (legalMoves.length === 0) {
    return { move: null, evalWhiteCp: 0, mateIn: null };
  }

  const deadline = performance.now() + preset.maxTimeMs;
  const state = {
    nodes: 0,
    aborted: false,
    tt: preset.useTT ? new Map() : null,
    killers: Array.from({ length: 24 }, () => [null, null]),
  };
  let prevBest = null;
  let scoredMoves = [];

  for (let d = 1; d <= preset.depth; d++) {
    const ordered = orderMoves([...legalMoves], prevBest);
    const roundScores = [];
    let alpha = -Infinity;
    const beta = Infinity;
    let abortedThisDepth = false;

    for (const move of ordered) {
      chess.move(move);
      const score = -negamax(
        chess,
        d - 1,
        1,
        -beta,
        -alpha,
        preset.quiesceDepth,
        deadline,
        state,
      );
      chess.undo();

      if (state.aborted) {
        abortedThisDepth = true;
        break;
      }
      if (score > alpha) {
        alpha = score;
        roundScores.push({ move, score });
      } else {
        roundScores.push({ move, score: alpha - 1 });
      }
    }

    if (abortedThisDepth && scoredMoves.length > 0) {
      break;
    }
    if (roundScores.length > 0) {
      roundScores.sort((a, b) => b.score - a.score);
      scoredMoves = roundScores;
      prevBest = roundScores[0].move;
      if (roundScores[0].score > MATE_BOUND) break;
    }
  }

  if (scoredMoves.length === 0) {
    return {
      move: legalMoves[0],
      evalWhiteCp: chess.turn() === 'w' ? evaluateStatic(chess) : -evaluateStatic(chess),
      mateIn: null,
    };
  }

  const bestScore = scoredMoves[0].score;
  let chosen = scoredMoves[0];

  // Calibrated natural variety on Easy/Medium without giving away mate or huge tactical swings
  if (bestScore < MATE_BOUND) {
    if (preset.noiseCp > 0) {
      const candidates = scoredMoves.filter((item) => bestScore - item.score <= preset.noiseCp);
      const pool = candidates.slice(0, Math.min(preset.poolSize, candidates.length));
      chosen = pool[Math.floor(Math.random() * pool.length)];
    } else if (chess.history().length < 4 && scoredMoves.length > 1) {
      const openingPool = scoredMoves.filter((item) => bestScore - item.score <= 12);
      if (openingPool.length > 1) {
        chosen = openingPool[Math.floor(Math.random() * Math.min(2, openingPool.length))];
      }
    }
  }

  const whiteCp = chess.turn() === 'w' ? bestScore : -bestScore;
  let mateIn = null;
  if (Math.abs(bestScore) > MATE_BOUND) {
    const plies = MATE_SCORE - Math.abs(bestScore);
    mateIn = (bestScore > 0 ? 1 : -1) * Math.ceil(plies / 2) * (chess.turn() === 'w' ? 1 : -1);
  }

  return {
    move: {
      from: chosen.move.from,
      to: chosen.move.to,
      promotion: chosen.move.promotion,
      san: chosen.move.san,
    },
    evalWhiteCp: whiteCp,
    mateIn,
    nodes: state.nodes,
  };
}

export class ChessAIEngine {
  constructor() {
    this.worker = null;
    this._reqId = 0;
    this._pending = new Map();
    this._initWorker();
  }

  _initWorker() {
    if (typeof Worker === 'undefined') return;
    try {
      this.worker = new Worker(new URL('./aiWorker.js', import.meta.url), {
        type: 'module',
      });
      this.worker.onmessage = (e) => {
        const { id, result } = e.data || {};
        const resolver = this._pending.get(id);
        if (resolver) {
          this._pending.delete(id);
          resolver(result);
        }
      };
      this.worker.onerror = () => {
        this.worker = null;
      };
    } catch {
      this.worker = null;
    }
  }

  _callWorker(payload) {
    if (!this.worker) {
      return Promise.resolve(computeBestMove(payload.fen, payload.difficulty));
    }
    const id = ++this._reqId;
    return new Promise((resolve) => {
      this._pending.set(id, resolve);
      this.worker.postMessage({ id, ...payload });
    });
  }

  async getBestMove(fen, difficulty = 'medium') {
    return this._callWorker({ type: 'bestMove', fen, difficulty });
  }

  async getHint(fen) {
    return this._callWorker({ type: 'bestMove', fen, difficulty: 'hard' });
  }

  evaluateImmediate(chess) {
    const cp = evaluateStatic(chess);
    return chess.turn() === 'w' ? cp : -cp;
  }

  dispose() {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    this._pending.clear();
  }
}
