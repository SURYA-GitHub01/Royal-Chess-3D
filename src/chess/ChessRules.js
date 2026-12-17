import { Chess } from 'chess.js';

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

const PIECE_VALUES = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

/**
 * Full FIDE chess rules engine powered by chess.js, augmented with stable
 * per-piece IDs so the 3D board can smoothly animate piece moves, castling,
 * en passant captures, promotions, and undo without rebuilding the whole board.
 */
export class ChessRules {
  constructor() {
    this.chess = new Chess();
    this._nextPieceUid = 1;
    /** @type {Map<string, { id: string, type: string, color: string }>} */
    this.pieceMap = new Map();
    /** @type {Array<{ id: string, type: string, color: string, capturedBy: string }>} */
    this.capturedPieces = [];
    /** @type {Array<object>} */
    this.undoStack = [];
    this._syncPieceMapFromScratch();
  }

  _makePieceId(color, type) {
    const id = `${color}_${type}_${this._nextPieceUid++}`;
    return id;
  }

  _syncPieceMapFromScratch() {
    this.pieceMap.clear();
    this.capturedPieces = [];
    const board = this.chess.board();
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const cell = board[r][c];
        if (!cell) continue;
        const sq = `${FILES[c]}${RANKS[r]}`;
        this.pieceMap.set(sq, {
          id: this._makePieceId(cell.color, cell.type),
          type: cell.type,
          color: cell.color,
        });
      }
    }
  }

  reset(fen) {
    if (fen) {
      this.chess.load(fen);
    } else {
      this.chess.reset();
    }
    this.undoStack = [];
    this._syncPieceMapFromScratch();
  }

  getTurn() {
    return this.chess.turn();
  }

  getFen() {
    return this.chess.fen();
  }

  getMoveCount() {
    return this.chess.history().length;
  }

  getHistoryVerbose() {
    return this.chess.history({ verbose: true });
  }

  getPieceAt(square) {
    return this.pieceMap.get(square) || null;
  }

  getAllActivePieces() {
    const out = [];
    for (const [square, piece] of this.pieceMap.entries()) {
      out.push({ square, ...piece });
    }
    return out;
  }

  getLegalMoves(square) {
    if (square) {
      return this.chess.moves({ square, verbose: true });
    }
    return this.chess.moves({ verbose: true });
  }

  isPromotionMove(from, to) {
    const moves = this.chess.moves({ square: from, verbose: true });
    return moves.some((m) => m.to === to && m.isPromotion());
  }

  /**
   * Executes a move and updates persistent piece IDs, captured stack, and undo snapshots.
   * Returns rich transition info for the 3D animator, or null if illegal.
   */
  makeMove({ from, to, promotion }) {
    let move;
    try {
      move = this.chess.move({ from, to, promotion });
    } catch {
      return null;
    }
    if (!move) return null;

    // Snapshot previous state for clean undo
    const prevSnapshot = {
      pieceMap: new Map(
        Array.from(this.pieceMap.entries(), ([sq, p]) => [sq, { ...p }]),
      ),
      capturedPieces: this.capturedPieces.map((p) => ({ ...p })),
    };
    this.undoStack.push(prevSnapshot);

    const movingPiece = this.pieceMap.get(move.from);
    let capturedSquare = null;
    let capturedRecord = null;
    let rookMove = null;
    let promoted = false;

    // Handle capture (including en passant where captured pawn sits behind target square)
    if (move.captured || move.isCapture() || move.isEnPassant()) {
      capturedSquare = move.isEnPassant()
        ? `${move.to[0]}${move.from[1]}`
        : move.to;
      const capPiece = this.pieceMap.get(capturedSquare);
      if (capPiece) {
        this.pieceMap.delete(capturedSquare);
        capturedRecord = {
          ...capPiece,
          capturedBy: move.color,
        };
        this.capturedPieces.push(capturedRecord);
      }
    }

    // Move main piece
    this.pieceMap.delete(move.from);
    if (movingPiece) {
      if (move.isPromotion() && move.promotion) {
        movingPiece.type = move.promotion;
        promoted = true;
      }
      this.pieceMap.set(move.to, movingPiece);
    }

    // Handle castling rook movement
    if (move.isKingsideCastle()) {
      const rank = move.from[1];
      const rookFrom = `h${rank}`;
      const rookTo = `f${rank}`;
      const rookPiece = this.pieceMap.get(rookFrom);
      if (rookPiece) {
        this.pieceMap.delete(rookFrom);
        this.pieceMap.set(rookTo, rookPiece);
        rookMove = { id: rookPiece.id, from: rookFrom, to: rookTo };
      }
    } else if (move.isQueensideCastle()) {
      const rank = move.from[1];
      const rookFrom = `a${rank}`;
      const rookTo = `d${rank}`;
      const rookPiece = this.pieceMap.get(rookFrom);
      if (rookPiece) {
        this.pieceMap.delete(rookFrom);
        this.pieceMap.set(rookTo, rookPiece);
        rookMove = { id: rookPiece.id, from: rookFrom, to: rookTo };
      }
    }

    return {
      move,
      movingId: movingPiece?.id || null,
      from: move.from,
      to: move.to,
      capturedSquare,
      capturedRecord,
      rookMove,
      promoted,
      newType: movingPiece?.type || null,
      color: move.color,
      status: this.getStatus(),
    };
  }

  undoLastMove() {
    const undone = this.chess.undo();
    if (!undone) return false;
    const prev = this.undoStack.pop();
    if (prev) {
      this.pieceMap = prev.pieceMap;
      this.capturedPieces = prev.capturedPieces;
    } else {
      this._syncPieceMapFromScratch();
    }
    return undone;
  }

  getKingSquare(color) {
    const squares = this.chess.findPiece({ type: 'k', color });
    return squares[0] || null;
  }

  getMaterialSummary() {
    let whiteMat = 0;
    let blackMat = 0;
    for (const piece of this.pieceMap.values()) {
      const v = PIECE_VALUES[piece.type] || 0;
      if (piece.color === 'w') whiteMat += v;
      else blackMat += v;
    }
    const whiteCaptured = this.capturedPieces.filter((p) => p.capturedBy === 'w');
    const blackCaptured = this.capturedPieces.filter((p) => p.capturedBy === 'b');
    const order = { q: 5, r: 4, b: 3, n: 2, p: 1 };
    whiteCaptured.sort((a, b) => (order[b.type] || 0) - (order[a.type] || 0));
    blackCaptured.sort((a, b) => (order[b.type] || 0) - (order[a.type] || 0));
    return {
      whiteAdvantage: whiteMat - blackMat,
      whiteCaptured,
      blackCaptured,
    };
  }

  getStatus() {
    const turn = this.chess.turn();
    const isCheck = this.chess.isCheck();
    const isCheckmate = this.chess.isCheckmate();
    const isStalemate = this.chess.isStalemate();
    const isThreefold = this.chess.isThreefoldRepetition();
    const isInsufficient = this.chess.isInsufficientMaterial();
    const isFiftyMoves = this.chess.isDrawByFiftyMoves();
    const isDraw = this.chess.isDraw();
    const isGameOver = this.chess.isGameOver();

    let reason = null;
    let winner = null;
    if (isCheckmate) {
      reason = 'checkmate';
      winner = turn === 'w' ? 'b' : 'w';
    } else if (isStalemate) {
      reason = 'stalemate';
    } else if (isThreefold) {
      reason = 'threefold';
    } else if (isInsufficient) {
      reason = 'insufficient';
    } else if (isFiftyMoves) {
      reason = 'fifty_moves';
    } else if (isDraw) {
      reason = 'draw';
    }

    return {
      turn,
      isCheck,
      isCheckmate,
      isStalemate,
      isDraw,
      isGameOver,
      reason,
      winner,
      checkedKingSquare: isCheck ? this.getKingSquare(turn) : null,
    };
  }
}
