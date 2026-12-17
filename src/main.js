import { ChessGame } from './chess/ChessGame.js';

const container = document.getElementById('chess-viewport');
try {
  const game = new ChessGame(container);
  window.__chessGame = game;

  window.addEventListener('beforeunload', () => {
    game.dispose();
  });
} catch (err) {
  console.error('Game boot failed:', err);
  const loaderMsg = document.querySelector('#loader-overlay p');
  if (loaderMsg) {
    loaderMsg.textContent = `Unable to start 3D engine: ${err?.message || 'WebGL error'}`;
  }
}
