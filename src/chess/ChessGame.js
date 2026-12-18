import { ChessRules } from './ChessRules.js';
import { ChessAIEngine, DIFFICULTY_PRESETS } from './ChessAI.js';
import { ChessAudio } from './ChessAudio.js';
import { ChessScene } from './ChessScene.js';
import { ChessUI } from './ChessUI.js';
import { CrazyGamesBridge } from './CrazyGamesBridge.js';

const TIME_CONTROLS = {
  untimed: { label: 'No Timer', seconds: 0, increment: 0 },
  blitz5: { label: '5 Min', seconds: 300, increment: 0 },
  rapid10: { label: '10 Min', seconds: 600, increment: 0 },
};

const HINT_STORAGE_KEY = 'royal_chess_hint_state_v1';

/**
 * Coordinates 3D rendering, FIDE chess rules, AI opponent, clocks, and HUD.
 */
export class ChessGame {
  constructor(container) {
    this.container = container;
    this.rules = new ChessRules();
    this.ai = new ChessAIEngine();
    this.audio = new ChessAudio();
    this.cg = new CrazyGamesBridge();
    this.cg.loadingStart();

    this.mode = 'ai'; // 'ai' or 'local'
    this.playerColor = 'w'; // In 'ai' mode, human side
    this.difficulty = 'medium';
    this.timeControlKey = 'untimed';
    this.autoFlipLocal = false;

    this.selectedSquare = null;
    this.legalMovesForSelected = [];
    this.lastMove = null;
    this.hintMove = null;
    this.pendingPromotion = null; // { from, to }
    this.isAiThinking = false;
    this.isReady = false;
    this.hasStarted = false;
    this.matchId = 1;
    this.evalWhiteCp = 0;
    this.mateIn = null;

    this.clocks = { w: 600, b: 600 };
    this._lastClockTick = performance.now();
    this._clockTimer = null;
    this._timeoutWinner = null;

    this.hintCredits = 0;
    this._hintStatePromise = null;
    this._isHintBusy = false;
    this._isAdPaused = false;
    this._platformMuted = false;
    this._unsubscribeCgSettings = () => {};
    this._onVisibilityChange = () => {
      this._lastClockTick = performance.now();
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this._onVisibilityChange);
    }

    this.scene = new ChessScene(container, {
      onSquareClick: (sq) => this._handleSquareClick(sq),
      onLoadProgress: (pct) => this.ui?.setLoadProgress(pct),
      onReady: () => this._handleSceneReady(),
    });

    this.ui = new ChessUI({
      difficultyPresets: DIFFICULTY_PRESETS,
      timeControls: TIME_CONTROLS,
      onNewGame: (opts) => this.startNewGame(opts),
      onUndo: () => this.undo(),
      onHint: () => this.requestHint(),
      onFlipBoard: () => this.flipBoard(),
      onCycleCamera: () => this.cycleCameraPreset(),
      onThemeChange: (theme) => this.scene.applyTheme(theme),
      onToggleMute: () => this.toggleMute(),
      onResign: () => this.resign(),
      onChoosePromotion: (pieceType) => this._completePromotion(pieceType),
      onMenuOpen: () => this.cg.gameplayStop(),
      onMenuClose: () => {
        if (this.hasStarted && !this.rules.getStatus().isGameOver && !this._timeoutWinner) {
          this.cg.gameplayStart();
        }
      },
    });

    this._startClockLoop();
    this._loadHintState();
    this._refreshUI();
  }

  _saveHintState() {
    this.cg.setSavedItem(
      HINT_STORAGE_KEY,
      JSON.stringify({ freeGranted: true, credits: Math.max(0, this.hintCredits) }),
    );
  }

  _syncForceMute() {
    this.audio.setForceMuted(this._platformMuted || this._isAdPaused);
  }

  _loadHintState() {
    if (this._hintStatePromise) return this._hintStatePromise;
    this._hintStatePromise = (async () => {
      await this.cg.init();
      this._platformMuted = this.cg.isAudioMutedByPlatform();
      this._syncForceMute();
      this._unsubscribeCgSettings = this.cg.onSettingsChange((settings) => {
        this._platformMuted = Boolean(settings.muteAudio);
        this._syncForceMute();
      });

      const raw = this.cg.getSavedItem(HINT_STORAGE_KEY);
      let loaded = false;
      if (raw) {
        try {
          const parsed = JSON.parse(raw);
          if (parsed && parsed.freeGranted === true) {
            this.hintCredits = Math.max(0, Math.floor(Number(parsed.credits) || 0));
            loaded = true;
          }
        } catch {
          // Corrupt storage value; re-initialize safely
        }
      }
      if (!loaded) {
        // Grant 1 free hint once for first-time players (persists across refreshes)
        this.hintCredits = 1;
        this._saveHintState();
      }
      this._refreshUI();
    })();
    return this._hintStatePromise;
  }

  _handleSceneReady() {
    this.isReady = true;
    try {
      this.scene.syncFromRules(this.rules);
      this.scene.setCameraView('w', 'angled', true);
    } catch (err) {
      console.error('Scene setup error:', err);
    }
    this.cg.loadingStop();
    this.ui.hideLoader();
    this.ui.showModeSelect(false);
    this._refreshAll();
  }

  startNewGame({ mode, side, difficulty, timeControl, autoFlipLocal } = {}) {
    this.matchId++;
    this.hasStarted = true;
    if (mode) this.mode = mode;
    if (difficulty) this.difficulty = difficulty;
    if (timeControl) this.timeControlKey = timeControl;
    if (typeof autoFlipLocal === 'boolean') this.autoFlipLocal = autoFlipLocal;

    if (side === 'random') {
      this.playerColor = Math.random() < 0.5 ? 'w' : 'b';
    } else if (side === 'w' || side === 'b') {
      this.playerColor = side;
    }

    this.rules.reset();
    this.selectedSquare = null;
    this.legalMovesForSelected = [];
    this.lastMove = null;
    this.hintMove = null;
    this.pendingPromotion = null;
    this.isAiThinking = false;
    this._timeoutWinner = null;
    this.evalWhiteCp = 0;
    this.mateIn = null;

    const tc = TIME_CONTROLS[this.timeControlKey] || TIME_CONTROLS.untimed;
    this.clocks = { w: tc.seconds, b: tc.seconds };
    this._lastClockTick = performance.now();

    if (this.isReady) {
      this.scene.syncFromRules(this.rules);
      const camSide = this.mode === 'ai' ? this.playerColor : 'w';
      this.scene.setCameraView(camSide, 'player');
      this.ui.setCameraLabel('player');
    }

    this.ui.hideModeSelect();
    this.ui.hideGameOver();
    this.ui.hidePromotion();
    this.cg.gameplayStart();
    this._refreshAll();
    this._maybeTriggerAiTurn(600);
  }

  _isHumanTurn() {
    if (!this.hasStarted || this._timeoutWinner || this.rules.getStatus().isGameOver) return false;
    if (this.mode === 'local') return true;
    return this.rules.getTurn() === this.playerColor && !this.isAiThinking;
  }

  _handleSquareClick(square) {
    if (!this.isReady || this.pendingPromotion || !this._isHumanTurn()) return;

    // 1. If a piece is already selected and clicked square is a legal destination -> move!
    const targetMove = this.legalMovesForSelected.find((m) => m.to === square);
    if (this.selectedSquare && targetMove) {
      if (this.rules.isPromotionMove(this.selectedSquare, square)) {
        this.pendingPromotion = { from: this.selectedSquare, to: square };
        this.ui.showPromotion(this.rules.getTurn());
        return;
      }
      this._executeMove({ from: this.selectedSquare, to: square });
      return;
    }

    // 2. Otherwise, check if clicked square holds a friendly piece
    const clickedPiece = this.rules.getPieceAt(square);
    const turn = this.rules.getTurn();
    if (clickedPiece && clickedPiece.color === turn) {
      if (this.selectedSquare === square) {
        this.selectedSquare = null;
        this.legalMovesForSelected = [];
      } else {
        this.selectedSquare = square;
        this.legalMovesForSelected = this.rules.getLegalMoves(square);
        this.audio.playSelect();
      }
      this._refreshHighlights();
      return;
    }

    // 3. Clicked empty or enemy square not in legal moves -> deselect
    if (this.selectedSquare) {
      this.selectedSquare = null;
      this.legalMovesForSelected = [];
      this._refreshHighlights();
    }
  }

  _completePromotion(pieceType) {
    if (!this.pendingPromotion) return;
    const { from, to } = this.pendingPromotion;
    this.pendingPromotion = null;
    this.ui.hidePromotion();
    this._executeMove({ from, to, promotion: pieceType });
  }

  _executeMove({ from, to, promotion }) {
    const moverColor = this.rules.getTurn();
    const transition = this.rules.makeMove({ from, to, promotion });
    if (!transition) return false;

    // Apply time increment
    const tc = TIME_CONTROLS[this.timeControlKey];
    if (tc && tc.seconds > 0 && tc.increment > 0 && this.rules.getMoveCount() > 1) {
      this.clocks[moverColor] += tc.increment;
    }

    this.selectedSquare = null;
    this.legalMovesForSelected = [];
    this.hintMove = null;
    this.lastMove = { from: transition.from, to: transition.to };

    let animDuration = 0;
    if (this.isReady) {
      animDuration = this.scene.animateTransition(transition, this.rules);
    }

    // Play realistic touchdown / battle strike / rebirth sound timed with action
    const { move, status } = transition;
    const activeMatchId = this.matchId;
    const isCap = Boolean(move.captured || move.isCapture() || move.isEnPassant());
    // Battle captures report their exact (slow-motion) weapon impact time so the hit sound lands on it
    const impactSec = this.isReady ? this.scene.lastCaptureImpactDelay : null;
    const landDelayMs = Math.round(
      isCap ? (impactSec ?? 0.93) * 1000 : transition.promoted ? 480 : animDuration * 720,
    );
    if (isCap && impactSec != null) {
      setTimeout(() => {
        if (this.matchId === activeMatchId) this.audio.playWhoosh?.();
      }, Math.max(0, Math.round(impactSec * 1000) - 260));
    }

    setTimeout(() => {
      if (this.matchId !== activeMatchId) return;
      if (transition.promoted) {
        if (isCap) {
          this.audio.playCapture();
          setTimeout(() => {
            if (this.matchId === activeMatchId) this.audio.playPromotion();
          }, Math.max(900, Math.round((animDuration - (impactSec ?? 0.93)) * 1000)));
        } else {
          this.audio.playPromotion();
        }
      }
      if (status.isGameOver) {
        if (!transition.promoted) {
          if (isCap) this.audio.playCapture();
          else this.audio.playMove();
        }
        const playerWon =
          status.isCheckmate &&
          (this.mode === 'local' || status.winner === this.playerColor);
        setTimeout(() => {
          if (this.matchId === activeMatchId) this.audio.playGameOver(playerWon);
        }, 200);
      } else if (status.isCheck) {
        if (!transition.promoted) {
          if (isCap) this.audio.playCapture();
          else this.audio.playMove();
        }
        this.audio.playCheck();
      } else if (move.isKingsideCastle() || move.isQueensideCastle()) {
        this.audio.playCastle();
      } else if (!transition.promoted) {
        if (isCap) this.audio.playCapture();
        else this.audio.playMove();
      }
    }, landDelayMs);

    // Fast immediate static eval update
    this.evalWhiteCp = this.ai.evaluateImmediate(this.rules.chess);
    this.mateIn = null;

    if (this.mode === 'local' && this.autoFlipLocal && !status.isGameOver) {
      const nextTurn = this.rules.getTurn();
      setTimeout(() => {
        if (this.matchId === activeMatchId) {
          this.scene.setCameraView(nextTurn, this.scene.cameraPreset);
        }
      }, Math.round(animDuration * 1000) + 220);
    }

    this._refreshAll();

    if (status.isGameOver) {
      setTimeout(() => {
        if (this.matchId === activeMatchId) this._showStatusGameOver(status);
      }, Math.round(animDuration * 1000) + 120);
    } else {
      // Wait for player's piece to land + ~920ms human-like beat before AI responds
      const aiWaitMs = Math.round(animDuration * 1000) + 920;
      this._maybeTriggerAiTurn(aiWaitMs);
    }
    return true;
  }

  async _maybeTriggerAiTurn(minWaitMs = 450) {
    if (this.mode !== 'ai') return;
    const status = this.rules.getStatus();
    if (status.isGameOver || this._timeoutWinner) return;
    if (this.rules.getTurn() === this.playerColor) return;

    const activeMatchId = this.matchId;
    const fen = this.rules.getFen();
    this.isAiThinking = true;
    this._refreshUI();

    const startTime = performance.now();
    const res = await this.ai.getBestMove(fen, this.difficulty);
    // Wait until player's piece finishes landing + brief readable beat before AI glides its piece
    const elapsed = performance.now() - startTime;
    if (elapsed < minWaitMs) {
      await new Promise((r) => setTimeout(r, minWaitMs - elapsed));
    }

    if (this.matchId !== activeMatchId) return;
    this.isAiThinking = false;

    if (res?.move) {
      this.evalWhiteCp = res.evalWhiteCp ?? this.evalWhiteCp;
      this.mateIn = res.mateIn ?? null;
      this._executeMove(res.move);
    } else {
      this._refreshUI();
    }
  }

  undo() {
    if (!this.hasStarted || this.isAiThinking || this.pendingPromotion) return;
    if (this.rules.getMoveCount() === 0) return;

    // In AI mode, undo back to the human's turn (usually 2 plies: AI + human)
    if (this.mode === 'ai') {
      if (this.rules.getTurn() === this.playerColor && this.rules.getMoveCount() >= 2) {
        this.rules.undoLastMove();
        this.rules.undoLastMove();
      } else {
        this.rules.undoLastMove();
      }
    } else {
      this.rules.undoLastMove();
    }

    this._timeoutWinner = null;
    this.selectedSquare = null;
    this.legalMovesForSelected = [];
    this.hintMove = null;

    const hist = this.rules.getHistoryVerbose();
    const prev = hist[hist.length - 1];
    this.lastMove = prev ? { from: prev.from, to: prev.to } : null;
    this.evalWhiteCp = this.ai.evaluateImmediate(this.rules.chess);
    this.mateIn = null;

    this.ui.hideGameOver();
    if (this.isReady) {
      this.scene.syncFromRules(this.rules);
    }
    this._refreshAll();
  }

  async requestHint() {
    if (!this.hasStarted || this.isAiThinking || this.pendingPromotion || this._isHintBusy) return;
    if (this.hintMove) return;
    const status = this.rules.getStatus();
    if (status.isGameOver || this._timeoutWinner) return;

    await this._loadHintState();
    const activeMatchId = this.matchId;

    if (this.hintCredits <= 0) {
      this._isHintBusy = true;
      this._refreshUI();

      const adResult = await this.cg.requestRewardedAd({
        onStart: () => {
          this._isAdPaused = true;
          this._syncForceMute();
        },
        onEnd: () => {
          this._isAdPaused = false;
          this._lastClockTick = performance.now();
          this._syncForceMute();
        },
      });

      if (!adResult.rewarded) {
        this._isHintBusy = false;
        this._refreshUI();
        this.ui.showToast(
          adResult.reason === 'unavailable'
            ? 'Rewarded ads are unavailable in local preview'
            : 'Watch the full ad to unlock a hint',
        );
        return;
      }

      // Redeem +1 hint and persist immediately so progress is never lost
      this.hintCredits += 1;
      this._saveHintState();

      const latestStatus = this.rules.getStatus();
      if (
        this.matchId !== activeMatchId ||
        !this.hasStarted ||
        latestStatus.isGameOver ||
        this._timeoutWinner ||
        this.isAiThinking
      ) {
        this._isHintBusy = false;
        this._refreshUI();
        this.ui.showToast('+1 Hint saved');
        return;
      }
    }

    this._isHintBusy = true;
    this._refreshUI();
    const fen = this.rules.getFen();
    const res = await this.ai.getHint(fen);
    this._isHintBusy = false;
    if (this.matchId !== activeMatchId || this.rules.getFen() !== fen) {
      this._refreshUI();
      return;
    }
    if (res?.move) {
      this.hintCredits = Math.max(0, this.hintCredits - 1);
      this._saveHintState();
      this.hintMove = res.move;
      this.evalWhiteCp = res.evalWhiteCp ?? this.evalWhiteCp;
      this.mateIn = res.mateIn ?? null;
      this._refreshAll();
    } else {
      this._refreshUI();
    }
  }

  flipBoard() {
    const next = this.scene.orientation === 'w' ? 'b' : 'w';
    this.scene.setCameraView(next, this.scene.cameraPreset);
  }

  cycleCameraPreset() {
    const order = ['player', 'angled', 'top'];
    const idx = order.indexOf(this.scene.cameraPreset);
    const next = order[(idx + 1) % order.length];
    this.scene.setCameraView(this.scene.orientation, next);
    this.ui.setCameraLabel(next);
  }

  toggleMute() {
    const next = !this.audio.isMuted();
    this.audio.setMuted(next);
    this.ui.setMuted(next);
  }

  resign() {
    if (!this.hasStarted || this.rules.getStatus().isGameOver || this._timeoutWinner) return;
    this.matchId++;
    this.isAiThinking = false;
    const loser = this.mode === 'ai' ? this.playerColor : this.rules.getTurn();
    const winner = loser === 'w' ? 'b' : 'w';
    this._timeoutWinner = winner;
    this.audio.playGameOver(false);
    this.cg.gameplayStop();
    this._refreshUI();
    this.ui.showGameOver({
      title: winner === 'w' ? 'White Wins' : 'Black Wins',
      subtitle: 'Victory by Resignation',
      moves: this.rules.getMoveCount(),
    });
  }

  _showStatusGameOver(status) {
    this.cg.gameplayStop();
    let title = 'Game Over';
    let subtitle = '';
    if (status.isCheckmate) {
      title = status.winner === 'w' ? 'White Wins!' : 'Black Wins!';
      subtitle = 'Checkmate';
      if (this.mode === 'local' || status.winner === this.playerColor) {
        this.cg.happytime();
      }
    } else if (status.reason === 'stalemate') {
      title = 'Draw';
      subtitle = 'Stalemate — no legal moves';
    } else if (status.reason === 'threefold') {
      title = 'Draw';
      subtitle = 'Threefold repetition';
    } else if (status.reason === 'insufficient') {
      title = 'Draw';
      subtitle = 'Insufficient checkmating material';
    } else if (status.reason === 'fifty_moves') {
      title = 'Draw';
      subtitle = '50-move rule';
    } else {
      title = 'Draw';
      subtitle = 'Drawn position';
    }

    this.ui.showGameOver({
      title,
      subtitle,
      moves: this.rules.getMoveCount(),
    });
  }

  _startClockLoop() {
    this._clockTimer = setInterval(() => {
      const tc = TIME_CONTROLS[this.timeControlKey];
      if (!tc || tc.seconds <= 0) {
        this._lastClockTick = performance.now();
        return;
      }
      const status = this.rules.getStatus();
      // Start counting only after first move, and pause while watching ads or tab-hidden
      if (
        this.rules.getMoveCount() === 0 ||
        status.isGameOver ||
        this._timeoutWinner ||
        this._isAdPaused ||
        (typeof document !== 'undefined' && document.hidden)
      ) {
        this._lastClockTick = performance.now();
        return;
      }
      const now = performance.now();
      const dt = (now - this._lastClockTick) / 1000;
      this._lastClockTick = now;

      const turn = this.rules.getTurn();
      this.clocks[turn] = Math.max(0, this.clocks[turn] - dt);
      if (this.clocks[turn] <= 0) {
        const winner = turn === 'w' ? 'b' : 'w';
        this._timeoutWinner = winner;
        this.isAiThinking = false;
        this.matchId++;
        this.audio.playGameOver(this.mode === 'ai' && winner === this.playerColor);
        this.cg.gameplayStop();
        this.ui.showGameOver({
          title: winner === 'w' ? 'White Wins!' : 'Black Wins!',
          subtitle: 'Victory on Time',
          moves: this.rules.getMoveCount(),
        });
      }
      this.ui.updateClocks(this.clocks, turn, tc.seconds > 0);
    }, 200);
  }

  _refreshHighlights() {
    const status = this.rules.getStatus();
    this.scene.setHighlights({
      selectedSquare: this.selectedSquare,
      legalMoves: this.legalMovesForSelected,
      lastMove: this.lastMove,
      checkedSquare: status.checkedKingSquare,
      hintMove: this.hintMove,
    });
  }

  _refreshUI() {
    const status = this.rules.getStatus();
    const tc = TIME_CONTROLS[this.timeControlKey];
    this.ui.renderState({
      hasStarted: this.hasStarted,
      mode: this.mode,
      playerColor: this.playerColor,
      difficulty: this.difficulty,
      turn: status.turn,
      isCheck: status.isCheck,
      isGameOver: status.isGameOver || !!this._timeoutWinner,
      isAiThinking: this.isAiThinking,
      history: this.rules.getHistoryVerbose(),
      material: this.rules.getMaterialSummary(),
      clocks: this.clocks,
      timed: tc.seconds > 0,
      evalWhiteCp: this.evalWhiteCp,
      mateIn: this.mateIn,
      canUndo: this.rules.getMoveCount() > 0 && !this.isAiThinking,
      hintCredits: this.hintCredits,
      isHintBusy: this._isHintBusy,
      hasActiveHint: Boolean(this.hintMove),
    });
  }

  _refreshAll() {
    this._refreshHighlights();
    this._refreshUI();
  }

  dispose() {
    clearInterval(this._clockTimer);
    this._unsubscribeCgSettings();
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this._onVisibilityChange);
    }
    this.ai.dispose();
    this.scene.dispose();
  }
}
