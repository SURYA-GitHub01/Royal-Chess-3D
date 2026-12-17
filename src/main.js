import { ChessGame } from './chess/ChessGame.js';

const container = document.getElementById('chess-viewport');
const game = new ChessGame(container);
window.__chessGame = game;

window.addEventListener('beforeunload', () => {
  game.dispose();
});
