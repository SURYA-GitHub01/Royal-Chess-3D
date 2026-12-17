const PIECE_UNICODE = {
  w: { k: '♔', q: '♕', r: '♖', b: '♗', n: '♘', p: '♙' },
  b: { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' },
};

function formatClock(sec) {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

/**
 * Full-screen luxury HUD with bold Single/Multiplayer menu
 * and an on-demand Match Details drawer.
 */
export class ChessUI {
  constructor(callbacks) {
    this.cb = callbacks;
    this.drawerOpen = false;
    this.toolsOpen = false;
    this.hasStarted = false;
    this._toastTimer = null;
    this.el = {
      loader: document.getElementById('loader-overlay'),
      loaderBar: document.getElementById('loader-bar-fill'),
      turnBadge: document.getElementById('turn-badge'),
      turnDot: document.getElementById('turn-dot'),
      turnText: document.getElementById('turn-text'),
      miniClockPill: document.getElementById('mini-clock-pill'),
      miniClockW: document.getElementById('mini-clock-w'),
      miniClockB: document.getElementById('mini-clock-b'),

      secondaryControls: document.getElementById('secondary-controls'),
      btnMobileTools: document.getElementById('btn-mobile-tools'),

      matchDrawer: document.getElementById('match-drawer'),
      btnDetails: document.getElementById('btn-details'),
      btnCloseDrawer: document.getElementById('btn-close-drawer'),

      topPlayerName: document.getElementById('top-player-name'),
      topPlayerTag: document.getElementById('top-player-tag'),
      topPlayerClock: document.getElementById('top-player-clock'),
      topCaptured: document.getElementById('top-captured'),
      topCard: document.getElementById('top-player-card'),

      bottomPlayerName: document.getElementById('bottom-player-name'),
      bottomPlayerTag: document.getElementById('bottom-player-tag'),
      bottomPlayerClock: document.getElementById('bottom-player-clock'),
      bottomCaptured: document.getElementById('bottom-captured'),
      bottomCard: document.getElementById('bottom-player-card'),

      moveList: document.getElementById('move-list'),
      btnUndo: document.getElementById('btn-undo'),
      btnHint: document.getElementById('btn-hint'),
      btnFlip: document.getElementById('btn-flip'),
      btnCamera: document.getElementById('btn-camera'),
      btnMute: document.getElementById('btn-mute'),
      btnResign: document.getElementById('btn-resign'),
      btnNewGame: document.getElementById('btn-new-game'),

      themeSelect: document.getElementById('theme-select'),
      newGameModal: document.getElementById('new-game-modal'),
      ngCancelBtn: document.getElementById('ng-cancel'),
      ngTitle: document.getElementById('ng-modal-title'),
      promoModal: document.getElementById('promotion-modal'),
      promoGrid: document.getElementById('promotion-options'),
      gameOverModal: document.getElementById('game-over-modal'),
      gameOverTitle: document.getElementById('game-over-title'),
      gameOverSubtitle: document.getElementById('game-over-subtitle'),
      gameOverMoves: document.getElementById('game-over-moves'),
      statusToast: document.getElementById('status-toast'),
    };

    this._bindEvents();
  }

  _bindEvents() {
    this.el.btnUndo.addEventListener('click', () => this.cb.onUndo());
    this.el.btnHint.addEventListener('click', () => this.cb.onHint());
    this.el.btnFlip.addEventListener('click', () => this.cb.onFlipBoard());
    this.el.btnCamera.addEventListener('click', () => this.cb.onCycleCamera());
    this.el.btnMute.addEventListener('click', () => this.cb.onToggleMute());
    this.el.btnResign.addEventListener('click', () => {
      this.setDrawerOpen(false);
      this.cb.onResign();
    });
    this.el.themeSelect.addEventListener('change', (e) => this.cb.onThemeChange(e.target.value));

    this.el.btnDetails.addEventListener('click', () => {
      this.setToolsOpen(false);
      this.setDrawerOpen(!this.drawerOpen);
    });
    this.el.btnCloseDrawer.addEventListener('click', () => {
      this.setDrawerOpen(false);
    });

    this.el.btnMobileTools.addEventListener('click', (e) => {
      e.stopPropagation();
      this.setToolsOpen(!this.toolsOpen);
    });

    document.addEventListener('click', (e) => {
      if (
        this.toolsOpen &&
        !this.el.secondaryControls.contains(e.target) &&
        e.target !== this.el.btnMobileTools
      ) {
        this.setToolsOpen(false);
      }
    });

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (this.drawerOpen) this.setDrawerOpen(false);
        if (this.toolsOpen) this.setToolsOpen(false);
      }
    });

    const ngModal = this.el.newGameModal;
    const modeCards = ngModal.querySelectorAll('[data-mode]');
    const sideBtns = ngModal.querySelectorAll('[data-side]');
    const diffBtns = ngModal.querySelectorAll('[data-diff]');
    const timeBtns = ngModal.querySelectorAll('[data-time]');
    const aiSection = document.getElementById('ng-ai-section');

    const activateGroup = (btns, clicked) => {
      btns.forEach((b) => b.classList.toggle('active', b === clicked));
    };

    modeCards.forEach((card) =>
      card.addEventListener('click', () => {
        activateGroup(modeCards, card);
        const isAi = card.dataset.mode === 'ai';
        aiSection.classList.toggle('hidden', !isAi);
      }),
    );
    sideBtns.forEach((btn) => btn.addEventListener('click', () => activateGroup(sideBtns, btn)));
    diffBtns.forEach((btn) => btn.addEventListener('click', () => activateGroup(diffBtns, btn)));
    timeBtns.forEach((btn) => btn.addEventListener('click', () => activateGroup(timeBtns, btn)));

    this.el.btnNewGame.addEventListener('click', () => {
      this.setToolsOpen(false);
      this.cb.onMenuOpen?.();
      this.showModeSelect(this.hasStarted);
    });
    this.el.ngCancelBtn.addEventListener('click', () => {
      if (this.hasStarted) {
        this.hideModeSelect();
        this.cb.onMenuClose?.();
      }
    });

    document.getElementById('ng-start').addEventListener('click', () => {
      const mode = ngModal.querySelector('[data-mode].active')?.dataset.mode || 'ai';
      const side = ngModal.querySelector('[data-side].active')?.dataset.side || 'w';
      const difficulty = ngModal.querySelector('[data-diff].active')?.dataset.diff || 'medium';
      const timeControl = ngModal.querySelector('[data-time].active')?.dataset.time || 'untimed';
      this.hideModeSelect();
      this.cb.onNewGame({
        mode,
        side,
        difficulty,
        timeControl,
        autoFlipLocal: false,
      });
    });

    document.getElementById('go-rematch').addEventListener('click', () => {
      this.hideGameOver();
      this.cb.onNewGame({});
    });
    document.getElementById('go-swap').addEventListener('click', () => {
      this.hideGameOver();
      this.cb.onNewGame({ side: this._lastPlayerColor === 'w' ? 'b' : 'w' });
    });
    document.getElementById('go-review').addEventListener('click', () => {
      this.hideGameOver();
    });
  }

  showModeSelect(canCancel = false) {
    this.el.ngCancelBtn.classList.toggle('hidden', !canCancel);
    this.el.ngTitle.textContent = canCancel ? 'NEW MATCH' : 'ROYAL CHESS 3D';
    this.el.newGameModal.classList.remove('hidden');
  }

  hideModeSelect() {
    this.el.newGameModal.classList.add('hidden');
  }

  setToolsOpen(open) {
    this.toolsOpen = !!open;
    this.el.secondaryControls.classList.toggle('open', this.toolsOpen);
    this.el.btnMobileTools.classList.toggle('active', this.toolsOpen);
  }

  setDrawerOpen(open) {
    this.drawerOpen = !!open;
    this.el.matchDrawer.classList.toggle('closed', !this.drawerOpen);
    this.el.btnDetails.classList.toggle('active', this.drawerOpen);
  }

  setLoadProgress(pct) {
    if (this.el.loaderBar) {
      this.el.loaderBar.style.width = `${Math.round(pct * 100)}%`;
    }
  }

  hideLoader() {
    if (this.el.loader) {
      this.el.loader.classList.add('fade-out');
      setTimeout(() => this.el.loader.classList.add('hidden'), 420);
    }
  }

  setCameraLabel(preset) {
    const names = { player: 'View: Player', angled: 'View: 3/4', top: 'View: Top' };
    this.el.btnCamera.textContent = names[preset] || 'View';
  }

  setMuted(muted) {
    this.el.btnMute.textContent = muted ? 'Sound: Off' : 'Sound: On';
    this.el.btnMute.classList.toggle('muted', muted);
  }

  setHintLoading(loading) {
    this.el.btnHint.disabled = loading;
    if (loading) {
      this.el.btnHint.textContent = '…';
    }
  }

  showToast(message, durationMs = 2600) {
    if (!this.el.statusToast) return;
    clearTimeout(this._toastTimer);
    this.el.statusToast.textContent = message;
    this.el.statusToast.classList.remove('hidden');
    this._toastTimer = setTimeout(() => {
      this.el.statusToast?.classList.add('hidden');
    }, durationMs);
  }

  showPromotion(color) {
    const pieces = [
      { type: 'q', label: 'Queen' },
      { type: 'r', label: 'Rook' },
      { type: 'b', label: 'Bishop' },
      { type: 'n', label: 'Knight' },
    ];
    this.el.promoGrid.innerHTML = '';
    pieces.forEach((p) => {
      const btn = document.createElement('button');
      btn.className = 'promo-choice';
      btn.innerHTML = `<span class="promo-glyph">${PIECE_UNICODE[color][p.type]}</span><span>${p.label}</span>`;
      btn.addEventListener('click', () => this.cb.onChoosePromotion(p.type));
      this.el.promoGrid.appendChild(btn);
    });
    this.el.promoModal.classList.remove('hidden');
  }

  hidePromotion() {
    this.el.promoModal.classList.add('hidden');
  }

  showGameOver({ title, subtitle, moves }) {
    this.el.gameOverTitle.textContent = title;
    this.el.gameOverSubtitle.textContent = subtitle;
    this.el.gameOverMoves.textContent = `${moves} moves played`;
    this.el.gameOverModal.classList.remove('hidden');
  }

  hideGameOver() {
    this.el.gameOverModal.classList.add('hidden');
  }

  updateClocks(clocks, turn, timed) {
    this.el.miniClockPill.classList.toggle('hidden', !timed || !this.hasStarted);
    if (!timed) {
      this.el.topPlayerClock.textContent = '∞';
      this.el.bottomPlayerClock.textContent = '∞';
      return;
    }

    const wStr = formatClock(clocks.w);
    const bStr = formatClock(clocks.b);
    this.el.miniClockW.textContent = wStr;
    this.el.miniClockB.textContent = bStr;
    this.el.miniClockW.parentElement.classList.toggle('active', turn === 'w');
    this.el.miniClockB.parentElement.classList.toggle('active', turn === 'b');

    const topColor = this._topColor || 'b';
    const bottomColor = this._bottomColor || 'w';
    this.el.topPlayerClock.textContent = formatClock(clocks[topColor]);
    this.el.bottomPlayerClock.textContent = formatClock(clocks[bottomColor]);
    this.el.topPlayerClock.classList.toggle('low-time', clocks[topColor] <= 20);
    this.el.bottomPlayerClock.classList.toggle('low-time', clocks[bottomColor] <= 20);
    this.el.topCard.classList.toggle('active-turn', turn === topColor);
    this.el.bottomCard.classList.toggle('active-turn', turn === bottomColor);
  }

  renderState(state) {
    this.hasStarted = !!state.hasStarted;
    this._lastPlayerColor = state.playerColor;
    const bottomColor = state.mode === 'ai' ? state.playerColor : 'w';
    const topColor = bottomColor === 'w' ? 'b' : 'w';
    this._topColor = topColor;
    this._bottomColor = bottomColor;

    const presetLabels = {
      easy: 'Easy',
      medium: 'Medium',
      hard: 'Hard',
    };

    if (state.mode === 'ai') {
      this.el.bottomPlayerName.textContent = `You (${bottomColor === 'w' ? 'White' : 'Black'})`;
      this.el.bottomPlayerTag.textContent = 'Single Player';
      this.el.topPlayerName.textContent = `Computer (${topColor === 'w' ? 'White' : 'Black'})`;
      this.el.topPlayerTag.textContent = presetLabels[state.difficulty] || 'Medium';
    } else {
      this.el.bottomPlayerName.textContent = 'Player 1 (White)';
      this.el.bottomPlayerTag.textContent = 'Multiplayer';
      this.el.topPlayerName.textContent = 'Player 2 (Black)';
      this.el.topPlayerTag.textContent = 'Multiplayer';
    }

    const badge = this.el.turnBadge;
    badge.classList.remove('in-check', 'ai-thinking', 'game-over');
    this.el.turnDot.className = `turn-dot ${state.turn === 'w' ? 'white' : 'black'}`;

    if (!state.hasStarted) {
      this.el.turnText.textContent = 'Choose Mode';
    } else if (state.isGameOver) {
      this.el.turnText.textContent = 'Game Over';
      badge.classList.add('game-over');
    } else if (state.isAiThinking) {
      this.el.turnText.textContent = 'Computer Thinking…';
      badge.classList.add('ai-thinking');
    } else if (state.isCheck) {
      this.el.turnText.textContent = `${state.turn === 'w' ? 'White' : 'Black'} in Check!`;
      badge.classList.add('in-check');
    } else if (state.mode === 'ai') {
      this.el.turnText.textContent =
        state.turn === state.playerColor ? 'Your Turn' : 'Computer Turn';
    } else {
      this.el.turnText.textContent =
        state.turn === 'w' ? 'Player 1 (White)' : 'Player 2 (Black)';
    }

    const renderCaptured = (el, color) => {
      const list =
        color === 'w' ? state.material.whiteCaptured : state.material.blackCaptured;
      const adv =
        color === 'w' ? state.material.whiteAdvantage : -state.material.whiteAdvantage;
      const glyphs = list.map((p) => PIECE_UNICODE[p.color][p.type]).join('');
      const advHtml = adv > 0 ? `<span class="mat-adv">+${adv}</span>` : '';
      el.innerHTML = `<span class="cap-glyphs">${glyphs || '—'}</span>${advHtml}`;
    };
    renderCaptured(this.el.topCaptured, topColor);
    renderCaptured(this.el.bottomCaptured, bottomColor);

    const hist = state.history || [];
    let rowsHtml = '';
    for (let i = 0; i < hist.length; i += 2) {
      const moveNum = Math.floor(i / 2) + 1;
      const wSan = hist[i]?.san || '';
      const bSan = hist[i + 1]?.san || '';
      const wLatest = i === hist.length - 1 ? 'latest' : '';
      const bLatest = i + 1 === hist.length - 1 ? 'latest' : '';
      rowsHtml += `
        <div class="move-row">
          <span class="move-num">${moveNum}.</span>
          <span class="move-san ${wLatest}">${wSan}</span>
          <span class="move-san ${bLatest}">${bSan}</span>
        </div>
      `;
    }
    this.el.moveList.innerHTML =
      rowsHtml || '<div class="move-empty">Click any piece to begin…</div>';
    this.el.moveList.scrollTop = this.el.moveList.scrollHeight;

    this.updateClocks(state.clocks, state.turn, state.timed);
    this.el.btnUndo.disabled = !state.hasStarted || !state.canUndo;

    const hintCredits = state.hintCredits ?? 0;
    const isHintBusy = Boolean(state.isHintBusy);
    this.el.btnHint.classList.toggle('hint-ad', hintCredits <= 0);
    if (isHintBusy) {
      this.el.btnHint.textContent = '…';
    } else if (hintCredits > 0) {
      this.el.btnHint.textContent = `Hint (${hintCredits})`;
      this.el.btnHint.title = `Show Best Move Hint (${hintCredits} left)`;
    } else {
      this.el.btnHint.textContent = 'Hint (Ad)';
      this.el.btnHint.title = 'Watch Ad to Redeem 1 Hint';
    }
    this.el.btnHint.disabled =
      !state.hasStarted ||
      state.isGameOver ||
      state.isAiThinking ||
      isHintBusy ||
      Boolean(state.hasActiveHint);

    const moveCounter = hist.length > 0 ? ` (${Math.ceil(hist.length / 2)})` : '';
    this.el.btnDetails.textContent = `Match Info${moveCounter}`;
  }
}
