import { computeBestMove } from './ChessAI.js';

self.onmessage = (event) => {
  const { id, fen, difficulty } = event.data || {};
  const result = computeBestMove(fen, difficulty);
  self.postMessage({ id, result });
};
