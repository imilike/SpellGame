(() => {
  'use strict';

  // 6 hexagonal axial directions: (dq, dr), with ds = -dq - dr
  const DIRS = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, -1],
    [-1, 1],
  ];

  // Visual theme for each of the 6 star corners
  // Corner index: 0=Top, 1=Top-Right, 2=Bottom-Right, 3=Bottom, 4=Bottom-Left, 5=Top-Left
  const CORNER_THEMES = {
    3: { name: '红方', color: '#e5484d', light: '#ff9094', dark: '#8f1d22', zone: 'rgba(229, 72, 77, 0.22)' },
    0: { name: '蓝方', color: '#3b82f6', light: '#93c5fd', dark: '#1d4ed8', zone: 'rgba(59, 130, 246, 0.22)' },
    5: { name: '绿方', color: '#22c55e', light: '#86efac', dark: '#15803d', zone: 'rgba(34, 197, 94, 0.22)' },
    2: { name: '黄方', color: '#eab308', light: '#fef08a', dark: '#a16207', zone: 'rgba(234, 179, 8, 0.22)' },
    4: { name: '紫方', color: '#a855f7', light: '#d8b4fe', dark: '#6b21a8', zone: 'rgba(168, 85, 247, 0.22)' },
    1: { name: '橙方', color: '#f97316', light: '#fdba74', dark: '#c2410c', zone: 'rgba(249, 115, 22, 0.22)' },
  };

  // Opposite target corner for each starting corner
  const OPPOSITE = { 0: 3, 1: 4, 2: 5, 3: 0, 4: 1, 5: 2 };

  // Seat assignments by player count (index 0 is always Bottom Corner 3 = Human)
  const SEAT_CONFIGS = {
    2: [3, 0],
    3: [3, 5, 1],
    4: [3, 5, 0, 2],
    6: [3, 4, 5, 0, 1, 2],
  };

  const keyOf = (q, r) => `${q},${r}`;

  function getCorner(q, r) {
    const s = -q - r;
    if (r < -4) return 0; // Top
    if (q > 4) return 1;  // Top-Right
    if (s < -4) return 2; // Bottom-Right
    if (r > 4) return 3;  // Bottom
    if (q < -4) return 4; // Bottom-Left
    if (s > 4) return 5;  // Top-Left
    return -1;            // Center hexagon
  }

  function forwardProgress(q, r, targetCorner) {
    const s = -q - r;
    switch (targetCorner) {
      case 0: return -r;
      case 1: return q;
      case 2: return -s;
      case 3: return r;
      case 4: return -q;
      case 5: return s;
      default: return 0;
    }
  }

  function lateralOffset(q, r, targetCorner) {
    switch (targetCorner) {
      case 0:
      case 3:
        return Math.abs(2 * q + r);
      case 1:
      case 4:
        return Math.abs(q + 2 * r);
      case 2:
      case 5:
        return Math.abs(q - r);
      default:
        return 0;
    }
  }

  // Generate the 121-hole Chinese Checkers board
  function buildBoardCells() {
    const cells = new Map();
    for (let q = -8; q <= 8; q++) {
      for (let r = -8; r <= 8; r++) {
        const s = -q - r;
        const inTriA = q <= 4 && r <= 4 && s <= 4;
        const inTriB = q >= -4 && r >= -4 && s >= -4;
        if (inTriA || inTriB) {
          const k = keyOf(q, r);
          cells.set(k, {
            key: k,
            q,
            r,
            s,
            corner: getCorner(q, r),
            // Normalized board coordinates (center at 0,0; tips at radius 4*sqrt(3) ≈ 6.928)
            nx: q + r * 0.5,
            ny: r * (Math.sqrt(3) / 2),
          });
        }
      }
    }
    return cells;
  }

  class ChineseCheckersGame {
    constructor() {
      this.cells = buildBoardCells();
      this.sound = new SoundEngine();

      // Settings
      this.settings = {
        playerCount: 2,
        mode: 'ai',          // 'ai' | 'local'
        difficulty: 'normal', // 'easy' | 'normal' | 'hard'
        jumpRule: 'long',    // 'long' (中国跳棋对称大跳，含邻跳) | 'classic' (纯邻跳)
      };

      // State
      this.board = new Map(); // cellKey -> playerId (0..N-1) or null
      this.players = [];
      this.currentTurn = 0;
      this.turnCount = 1;
      this.winner = null;
      this.history = [];
      this.lastMove = null; // { from, to, playerId }
      this.aiLastMoveByPlayer = new Map();

      // Selection & UI state
      this.selectedKey = null;
      this.validMoves = new Map(); // destKey -> pathArray [k0, k1, ..., dest]
      this.hoverKey = null;
      this.hintMove = null; // { from, to, path }

      // Animation state
      this.animation = null; // { playerId, path, segIndex, segStart, segDur, onDone }
      this.ripples = [];     // { x, y, color, start, dur }
      this.aiTimer = null;

      // Canvas & geometry
      this.canvas = document.getElementById('board-canvas');
      this.ctx = this.canvas.getContext('2d');
      this.layout = { cx: 0, cy: 0, scale: 30, holeRadius: 10, marbleRadius: 12 };

      this._bindDOM();
      this._handleResize();
      this.startNewGame();
      this._startRenderLoop();
    }

    _bindDOM() {
      this.elTurnDot = document.getElementById('turn-dot');
      this.elTurnText = document.getElementById('turn-text');
      this.elTurnMoves = document.getElementById('turn-moves');
      this.elRuleBadge = document.getElementById('rule-badge');
      this.elPlayerList = document.getElementById('player-list');
      this.elToast = document.getElementById('toast');

      this.btnUndo = document.getElementById('btn-undo');
      this.btnHint = document.getElementById('btn-hint');
      this.btnSound = document.getElementById('btn-sound');
      this.elSoundIcon = document.getElementById('sound-icon');
      this.btnNew = document.getElementById('btn-new');

      this.setupModal = document.getElementById('setup-modal');
      this.victoryModal = document.getElementById('victory-modal');
      this.elVictoryTitle = document.getElementById('victory-title');
      this.elVictorySub = document.getElementById('victory-sub');
      this.elRuleDesc = document.getElementById('rule-desc');
      this.elGroupDiff = document.getElementById('group-difficulty');

      // Toolbar actions
      this.btnUndo.addEventListener('click', () => this.undo());
      this.btnHint.addEventListener('click', () => this.showHint());
      this.btnSound.addEventListener('click', () => {
        const on = this.sound.toggle();
        this.elSoundIcon.textContent = on ? '🔊' : '🔇';
        this.showToast(on ? '音效已开启' : '音效已静音');
      });
      this.btnNew.addEventListener('click', () => this.openSetupModal());

      // Setup modal controls
      this._bindSegmented('seg-players', (v) => { this._draftSettings.playerCount = Number(v); });
      this._bindSegmented('seg-mode', (v) => {
        this._draftSettings.mode = v;
        this.elGroupDiff.style.display = v === 'ai' ? 'flex' : 'none';
      });
      this._bindSegmented('seg-difficulty', (v) => { this._draftSettings.difficulty = v; });
      this._bindSegmented('seg-rule', (v) => {
        this._draftSettings.jumpRule = v;
        this.elRuleDesc.textContent = v === 'classic'
          ? '经典规则：跳过相邻的一颗棋子落到其正后方空位，支持连续跳跃。'
          : '远距大跳：沿直线跳过对称距离的单颗棋子（两侧空格数相同），可轻松跨越大半个棋盘！';
      });

      document.getElementById('btn-close-setup').addEventListener('click', () => this.closeSetupModal());
      document.getElementById('btn-cancel-setup').addEventListener('click', () => this.closeSetupModal());
      document.getElementById('btn-start-game').addEventListener('click', () => {
        this.settings = { ...this._draftSettings };
        this.closeSetupModal();
        this.startNewGame();
      });

      // Victory modal
      document.getElementById('btn-victory-rematch').addEventListener('click', () => {
        this.victoryModal.classList.add('hidden');
        this.startNewGame();
      });
      document.getElementById('btn-victory-setup').addEventListener('click', () => {
        this.victoryModal.classList.add('hidden');
        this.openSetupModal();
      });

      // Keyboard shortcuts
      window.addEventListener('keydown', (e) => {
        if (!this.setupModal.classList.contains('hidden')) {
          if (e.key === 'Escape') this.closeSetupModal();
          return;
        }
        if (e.key === 'z' || e.key === 'Z') this.undo();
        if (e.key === 'h' || e.key === 'H') this.showHint();
        if (e.key === 'Escape') {
          this.selectedKey = null;
          this.validMoves.clear();
          this.hintMove = null;
        }
      });

      // Canvas pointer events
      this.canvas.addEventListener('pointermove', (e) => this._onPointerMove(e));
      this.canvas.addEventListener('pointerleave', () => { this.hoverKey = null; });
      this.canvas.addEventListener('pointerdown', (e) => this._onPointerDown(e));

      window.addEventListener('resize', () => this._handleResize());
      if (typeof ResizeObserver !== 'undefined') {
        this._resizeObserver = new ResizeObserver(() => this._handleResize());
        this._resizeObserver.observe(this.canvas.parentElement);
      }
    }

    _bindSegmented(id, onChange) {
      const container = document.getElementById(id);
      container.querySelectorAll('button').forEach((btn) => {
        btn.addEventListener('click', () => {
          container.querySelectorAll('button').forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          onChange(btn.dataset.value);
        });
      });
    }

    _setSegmentedValue(id, value) {
      const container = document.getElementById(id);
      container.querySelectorAll('button').forEach((b) => {
        b.classList.toggle('active', b.dataset.value === String(value));
      });
    }

    openSetupModal() {
      this._draftSettings = { ...this.settings };
      this._setSegmentedValue('seg-players', this.settings.playerCount);
      this._setSegmentedValue('seg-mode', this.settings.mode);
      this._setSegmentedValue('seg-difficulty', this.settings.difficulty);
      this._setSegmentedValue('seg-rule', this.settings.jumpRule);
      this.elGroupDiff.style.display = this.settings.mode === 'ai' ? 'flex' : 'none';
      this.elRuleDesc.textContent = this.settings.jumpRule === 'classic'
        ? '经典规则：跳过相邻的一颗棋子落到其正后方空位，支持连续跳跃。'
        : '远距大跳：沿直线跳过对称距离的单颗棋子（两侧空格数相同），可轻松跨越大半个棋盘！';
      this.setupModal.classList.remove('hidden');
    }

    closeSetupModal() {
      this.setupModal.classList.add('hidden');
    }

    startNewGame() {
      if (this.aiTimer) {
        clearTimeout(this.aiTimer);
        this.aiTimer = null;
      }
      this.animation = null;
      this.ripples = [];
      this.winner = null;
      this.history = [];
      this.lastMove = null;
      this.selectedKey = null;
      this.validMoves.clear();
      this.hintMove = null;
      this.aiLastMoveByPlayer.clear();
      this.currentTurn = 0;
      this.turnCount = 1;

      // Initialize empty board
      this.board.clear();
      for (const k of this.cells.keys()) {
        this.board.set(k, null);
      }

      // Create players
      const corners = SEAT_CONFIGS[this.settings.playerCount];
      this.players = corners.map((corner, idx) => {
        const theme = CORNER_THEMES[corner];
        const isAI = this.settings.mode === 'ai' && idx > 0;
        return {
          id: idx,
          corner,
          targetCorner: OPPOSITE[corner],
          name: theme.name,
          color: theme.color,
          light: theme.light,
          dark: theme.dark,
          zone: theme.zone,
          isAI,
        };
      });

      // Place 10 marbles in each player's home corner
      for (const cell of this.cells.values()) {
        const owner = this.players.find((p) => p.corner === cell.corner);
        if (owner) {
          this.board.set(cell.key, owner.id);
        }
      }

      this._updateHUD();
      this.victoryModal.classList.add('hidden');
      this.showToast('对局开始，红方先手！');
    }

    // Compute all legal destinations from startKey: returns Map<destKey, pathArray>
    getLegalMoves(startKey) {
      const moves = new Map();
      const startCell = this.cells.get(startKey);
      if (!startCell) return moves;

      // 1) Adjacent single-step moves
      for (const [dq, dr] of DIRS) {
        const nk = keyOf(startCell.q + dq, startCell.r + dr);
        if (this.cells.has(nk) && this.board.get(nk) === null) {
          moves.set(nk, [startKey, nk]);
        }
      }

      // 2) Multi-hop jumps via BFS
      const visited = new Set([startKey]);
      const queue = [{ key: startKey, path: [startKey] }];

      while (queue.length > 0) {
        const { key: curKey, path } = queue.shift();
        const cur = this.cells.get(curKey);

        for (const [dq, dr] of DIRS) {
          if (this.settings.jumpRule === 'classic') {
            const overKey = keyOf(cur.q + dq, cur.r + dr);
            const landKey = keyOf(cur.q + 2 * dq, cur.r + 2 * dr);
            if (!this.cells.has(overKey) || !this.cells.has(landKey)) continue;

            const overOccupied = overKey !== startKey && this.board.get(overKey) !== null;
            const landEmpty = landKey === startKey || this.board.get(landKey) === null;

            if (overOccupied && landEmpty && !visited.has(landKey)) {
              visited.add(landKey);
              const nextPath = [...path, landKey];
              moves.set(landKey, nextPath);
              queue.push({ key: landKey, path: nextPath });
            }
          } else {
            // Long symmetric jump: scan for first occupied pivot at distance d, then d empty spaces beyond
            let d = 1;
            let pivotFound = false;
            while (true) {
              const probeKey = keyOf(cur.q + d * dq, cur.r + d * dr);
              if (!this.cells.has(probeKey)) break;
              const occupied = probeKey !== startKey && this.board.get(probeKey) !== null;
              if (occupied) {
                pivotFound = true;
                break;
              }
              d++;
            }
            if (!pivotFound) continue;

            const landKey = keyOf(cur.q + 2 * d * dq, cur.r + 2 * d * dr);
            if (!this.cells.has(landKey) || visited.has(landKey)) continue;

            // Verify all cells strictly between pivot (d) and landing (2*d), plus landing itself, are empty
            let clear = true;
            for (let step = d + 1; step <= 2 * d; step++) {
              const checkKey = keyOf(cur.q + step * dq, cur.r + step * dr);
              if (!this.cells.has(checkKey)) {
                clear = false;
                break;
              }
              const occ = checkKey !== startKey && this.board.get(checkKey) !== null;
              if (occ) {
                clear = false;
                break;
              }
            }

            if (clear) {
              visited.add(landKey);
              const nextPath = [...path, landKey];
              moves.set(landKey, nextPath);
              queue.push({ key: landKey, path: nextPath });
            }
          }
        }
      }

      return moves;
    }

    // Execute a move with smooth hopping animation
    executeMove(fromKey, toKey, path) {
      const player = this.players[this.currentTurn];
      if (!player || this.winner !== null || this.animation) return;

      // Save undo snapshot
      this.history.push({
        board: new Map(this.board),
        currentTurn: this.currentTurn,
        turnCount: this.turnCount,
        lastMove: this.lastMove,
      });

      this.selectedKey = null;
      this.validMoves.clear();
      this.hintMove = null;

      // Temporarily lift piece from board during animation
      this.board.set(fromKey, null);

      const segDur = path.length > 2 ? 175 : 195;
      this.animation = {
        playerId: player.id,
        path,
        segIndex: 0,
        segStart: performance.now(),
        segDur,
        onDone: () => {
          this.board.set(toKey, player.id);
          this.lastMove = { from: fromKey, to: toKey, playerId: player.id };
          if (player.isAI) {
            this.aiLastMoveByPlayer.set(player.id, { from: fromKey, to: toKey });
          }

          // Spawn landing ripple
          const pos = this._cellToPixel(this.cells.get(toKey));
          this.ripples.push({
            x: pos.x,
            y: pos.y,
            color: player.light,
            start: performance.now(),
            dur: 420,
          });

          // Check victory
          if (this._countInTarget(player) === 10) {
            this.winner = player;
            this.sound.playVictory();
            this._updateHUD();
            this._showVictoryModal(player);
            return;
          }

          // Advance turn
          this.currentTurn = (this.currentTurn + 1) % this.players.length;
          if (this.currentTurn === 0) {
            this.turnCount++;
          }
          this._updateHUD();

          // Trigger AI if next player is AI
          const nextPlayer = this.players[this.currentTurn];
          if (nextPlayer.isAI && this.winner === null) {
            this._scheduleAI();
          }
        },
      };
    }

    _countInTarget(player) {
      let count = 0;
      for (const [k, ownerId] of this.board.entries()) {
        if (ownerId === player.id && this.cells.get(k).corner === player.targetCorner) {
          count++;
        }
      }
      return count;
    }

    undo() {
      if (this.animation || this.history.length === 0) return;
      if (this.aiTimer) {
        clearTimeout(this.aiTimer);
        this.aiTimer = null;
      }

      // In AI mode, rewind back to the most recent human turn
      let snap = this.history.pop();
      if (this.settings.mode === 'ai') {
        while (snap && this.players[snap.currentTurn].isAI && this.history.length > 0) {
          snap = this.history.pop();
        }
      }

      if (!snap) return;
      this.board = snap.board;
      this.currentTurn = snap.currentTurn;
      this.turnCount = snap.turnCount;
      this.lastMove = snap.lastMove;
      this.winner = null;
      this.selectedKey = null;
      this.validMoves.clear();
      this.hintMove = null;
      this.victoryModal.classList.add('hidden');

      this._updateHUD();
      this.showToast('已悔棋');
    }

    showHint() {
      if (this.animation || this.winner !== null) return;
      const player = this.players[this.currentTurn];
      if (player.isAI) return;

      const best = this._pickBestMove(player, 'hint');
      if (!best) return;
      this.hintMove = best;
      this.selectedKey = best.from;
      this.validMoves = this.getLegalMoves(best.from);
      this.sound.playSelect();
      const hops = best.path.length - 1;
      this.showToast(hops > 1 ? `推荐走法：${hops} 连跳！` : '已高亮推荐走法');
    }

    _scheduleAI() {
      const delay = this.settings.playerCount > 3 ? 280 : 380;
      this.aiTimer = setTimeout(() => {
        this.aiTimer = null;
        if (this.winner !== null) return;
        const player = this.players[this.currentTurn];
        if (!player || !player.isAI) return;

        const move = this._pickBestMove(player, this.settings.difficulty);
        if (move) {
          this.executeMove(move.from, move.to, move.path);
        }
      }, delay);
    }

    _pickBestMove(player, difficulty) {
      // Gather all pieces owned by player
      const pieces = [];
      let minProgress = Infinity;
      for (const [k, ownerId] of this.board.entries()) {
        if (ownerId === player.id) {
          const cell = this.cells.get(k);
          const prog = forwardProgress(cell.q, cell.r, player.targetCorner);
          if (prog < minProgress) minProgress = prog;
          pieces.push({ key: k, cell, prog });
        }
      }

      const candidates = [];
      const prevAI = this.aiLastMoveByPlayer.get(player.id);

      for (const piece of pieces) {
        const legal = this.getLegalMoves(piece.key);
        const fromInTarget = piece.cell.corner === player.targetCorner;
        const fromLat = lateralOffset(piece.cell.q, piece.cell.r, player.targetCorner);

        for (const [destKey, path] of legal.entries()) {
          const destCell = this.cells.get(destKey);
          const toProg = forwardProgress(destCell.q, destCell.r, player.targetCorner);
          const toLat = lateralOffset(destCell.q, destCell.r, player.targetCorner);
          const toInTarget = destCell.corner === player.targetCorner;

          const deltaProg = toProg - piece.prog;
          const isHint = difficulty === 'hint';

          // Base score: forward progress (diminishing returns for weaker AIs so they don't always snipe giant jumps)
          let effectiveDelta = deltaProg;
          if (difficulty === 'easy' && deltaProg > 2) {
            effectiveDelta = 2 + (deltaProg - 2) * 0.2;
          } else if (difficulty === 'normal' && deltaProg > 3) {
            effectiveDelta = 3 + (deltaProg - 3) * 0.35;
          }
          let score = effectiveDelta * 12;

          // Strongly discourage leaving the target zone once inside
          if (fromInTarget && !toInTarget) {
            score -= 45;
          }

          // Bonus for entering the target zone, especially deeper holes
          if (!fromInTarget && toInTarget) {
            score += (difficulty === 'easy' ? 6 : 12) + (toProg - 4) * (isHint || difficulty === 'hard' ? 3.5 : 1.5);
          } else if (fromInTarget && toInTarget) {
            // Filling deeper tip holes frees up entry slots for teammates
            score += deltaProg * (isHint || difficulty === 'hard' ? 5 : 2);
          }

          // Rescue stragglers: extra incentive to advance rear-most marbles
          const stragglerMul = difficulty === 'easy' ? 0.1 : difficulty === 'normal' ? 0.3 : 1;
          if (piece.prog <= minProgress + 1 && deltaProg > 0) {
            score += 6.5 * stragglerMul;
          } else if (piece.prog <= minProgress + 3 && deltaProg > 0) {
            score += 2.5 * stragglerMul;
          }

          // Center corridor preference (stronger in mid-board, relaxed near goal)
          if (!toInTarget) {
            const centerMul = difficulty === 'easy' ? 0.15 : difficulty === 'normal' ? 0.35 : 1;
            score += ((fromLat - toLat) * 1.45 - toLat * 0.28) * centerMul;
          }

          // Multi-hop chains: weaker AIs frequently overlook multi-hop combos
          if (path.length > 2 && deltaProg > 0) {
            if (difficulty === 'easy' && Math.random() < 0.85) {
              score -= 35;
            } else if (difficulty === 'normal' && ((path.length > 3 && Math.random() < 0.8) || Math.random() < 0.55)) {
              score -= 26;
            } else {
              score += (path.length - 2) * (isHint || difficulty === 'hard' ? 1.6 : 0.4);
            }
          }

          // Avoid back-and-forth oscillation
          if (prevAI && prevAI.from === destKey && prevAI.to === piece.key) {
            score -= 30;
          }

          // Difficulty-based randomness
          const noise = difficulty === 'easy' ? 48 : difficulty === 'normal' ? 32 : difficulty === 'hard' ? 6 : 0.3;
          score += (Math.random() - 0.5) * noise;

          candidates.push({ from: piece.key, to: destKey, path, score, deltaProg });
        }
      }

      if (candidates.length === 0) return null;
      candidates.sort((a, b) => b.score - a.score);

      // Hint & Hard difficulty: 2-ply self-follow-up check on top 8 candidates
      if ((difficulty === 'hint' || difficulty === 'hard') && candidates.length > 1) {
        const topK = candidates.slice(0, Math.min(8, candidates.length));
        let bestMove = topK[0];
        let bestTotal = -Infinity;

        for (const cand of topK) {
          // Simulate move
          this.board.set(cand.from, null);
          this.board.set(cand.to, player.id);

          // Check immediate win!
          if (this._countInTarget(player) === 10) {
            this.board.set(cand.to, null);
            this.board.set(cand.from, player.id);
            return cand;
          }

          // Best immediate follow-up progress for the moved piece
          const nextMoves = this.getLegalMoves(cand.to);
          const curProg = forwardProgress(this.cells.get(cand.to).q, this.cells.get(cand.to).r, player.targetCorner);
          let bestFollow = 0;
          for (const nextKey of nextMoves.keys()) {
            const nc = this.cells.get(nextKey);
            const gain = forwardProgress(nc.q, nc.r, player.targetCorner) - curProg;
            if (gain > bestFollow) bestFollow = gain;
          }

          // Undo simulation
          this.board.set(cand.to, null);
          this.board.set(cand.from, player.id);

          const total = cand.score + bestFollow * (difficulty === 'hint' ? 2.2 : 1.2);
          if (total > bestTotal) {
            bestTotal = total;
            bestMove = cand;
          }
        }
        return bestMove;
      }

      // Easy difficulty: picks loosely from top 10 forward/neutral moves
      if (difficulty === 'easy' && candidates.length >= 2) {
        const pool = candidates.slice(0, Math.min(10, candidates.length)).filter((c) => c.deltaProg >= 0);
        if (pool.length >= 2 && Math.random() < 0.8) {
          return pool[Math.floor(Math.random() * pool.length)];
        }
      }

      // Normal difficulty: frequently picks a casual move from top 6 forward moves
      if (difficulty === 'normal' && candidates.length >= 3 && Math.random() < 0.65) {
        const pool = candidates.slice(0, Math.min(6, candidates.length)).filter((c) => c.deltaProg > 0);
        if (pool.length >= 2) {
          return pool[Math.floor(Math.random() * pool.length)];
        }
      }

      return candidates[0];
    }

    // ---- HUD Updates ----

    _updateHUD() {
      const active = this.players[this.currentTurn];
      if (!active) return;

      const ruleName = this.settings.jumpRule === 'classic' ? '经典邻跳' : '远距大跳';
      const modeName = this.settings.mode === 'ai'
        ? `${this.settings.playerCount}人人机`
        : `${this.settings.playerCount}人本地`;
      this.elRuleBadge.textContent = `${ruleName} · ${modeName}`;

      this.elTurnDot.style.background = active.color;
      this.elTurnDot.style.color = active.color;
      this.elTurnText.textContent = this.winner
        ? `${this.winner.name}获胜！`
        : `${active.name}${active.isAI ? ' (思考中...)' : '回合'}`;
      this.elTurnMoves.textContent = `第 ${this.turnCount} 轮`;

      this.btnUndo.disabled = this.history.length === 0 || !!this.animation;
      this.btnHint.disabled = active.isAI || this.winner !== null || !!this.animation;

      // Render player progress cards
      this.elPlayerList.innerHTML = '';
      for (const p of this.players) {
        const score = this._countInTarget(p);
        const li = document.createElement('li');
        li.className = 'player-row' + (p.id === this.currentTurn && !this.winner ? ' active' : '');
        li.innerHTML = `
          <span class="player-marble" style="background: radial-gradient(circle at 32% 30%, ${p.light}, ${p.color} 55%, ${p.dark})"></span>
          <div class="player-info">
            <div class="player-name">
              <span>${p.name}</span>
              <span class="player-tag">${p.isAI ? '电脑' : '玩家'}</span>
            </div>
            <div class="progress-track">
              <div class="progress-fill" style="width:${score * 10}%; background:${p.color}"></div>
            </div>
          </div>
          <span class="player-score">${score}/10</span>
        `;
        this.elPlayerList.appendChild(li);
      }
    }

    _showVictoryModal(player) {
      this.elVictoryTitle.textContent = `${player.name}获胜！`;
      this.elVictoryTitle.style.color = player.light;
      this.elVictorySub.textContent = `共经历 ${this.turnCount} 轮，${player.name}率先将全部 10 颗棋子移入对面阵营！`;
      this.victoryModal.classList.remove('hidden');
    }

    showToast(msg) {
      this.elToast.textContent = msg;
      this.elToast.classList.add('show');
      clearTimeout(this._toastTimer);
      this._toastTimer = setTimeout(() => {
        this.elToast.classList.remove('show');
      }, 2000);
    }

    // ---- Canvas Layout & Input ----

    _handleResize() {
      const wrap = this.canvas.parentElement;
      const rect = wrap.getBoundingClientRect();
      const size = Math.floor(Math.max(260, Math.min(rect.width, rect.height)));
      if (size === this.layout.size) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      this.canvas.style.width = `${size}px`;
      this.canvas.style.height = `${size}px`;
      this.canvas.width = Math.round(size * dpr);
      this.canvas.height = Math.round(size * dpr);
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Board tips are at radius 4*sqrt(3) ≈ 6.928; leave margin for wooden rim
      const scale = (size * 0.425) / 6.928;
      this.layout = {
        size,
        cx: size / 2,
        cy: size / 2,
        scale,
        holeRadius: Math.max(5.5, scale * 0.30),
        marbleRadius: Math.max(7.5, scale * 0.41),
      };
    }

    _cellToPixel(cell) {
      return {
        x: this.layout.cx + cell.nx * this.layout.scale,
        y: this.layout.cy + cell.ny * this.layout.scale,
      };
    }

    _hitTestCell(clientX, clientY) {
      const rect = this.canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      const px = (clientX - rect.left) * (this.layout.size / rect.width);
      const py = (clientY - rect.top) * (this.layout.size / rect.height);
      const hitDistSq = (this.layout.scale * 0.48) ** 2;

      let bestKey = null;
      let bestDistSq = hitDistSq;
      for (const cell of this.cells.values()) {
        const pos = this._cellToPixel(cell);
        const dx = px - pos.x;
        const dy = py - pos.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < bestDistSq) {
          bestDistSq = d2;
          bestKey = cell.key;
        }
      }
      return bestKey;
    }

    _onPointerMove(e) {
      const hit = this._hitTestCell(e.clientX, e.clientY);
      this.hoverKey = hit;
      const active = this.players[this.currentTurn];
      if (!active || active.isAI || this.animation || this.winner) {
        this.canvas.style.cursor = 'default';
        return;
      }
      const isSelectable = hit && this.board.get(hit) === active.id;
      const isTarget = hit && this.validMoves.has(hit);
      this.canvas.style.cursor = (isSelectable || isTarget) ? 'pointer' : 'default';
    }

    _onPointerDown(e) {
      if (this.animation || this.winner !== null) return;
      const active = this.players[this.currentTurn];
      if (!active || active.isAI) return;

      const hit = this._hitTestCell(e.clientX, e.clientY);
      if (!hit) {
        this.selectedKey = null;
        this.validMoves.clear();
        this.hintMove = null;
        return;
      }

      // Clicking a valid destination executes the move
      if (this.selectedKey && this.validMoves.has(hit)) {
        const path = this.validMoves.get(hit);
        this.executeMove(this.selectedKey, hit, path);
        return;
      }

      // Clicking one's own marble selects it
      if (this.board.get(hit) === active.id) {
        if (this.selectedKey === hit) {
          this.selectedKey = null;
          this.validMoves.clear();
        } else {
          this.selectedKey = hit;
          this.validMoves = this.getLegalMoves(hit);
          this.hintMove = null;
          this.sound.playSelect();
        }
        return;
      }

      // Clicking elsewhere clears selection
      this.selectedKey = null;
      this.validMoves.clear();
      this.hintMove = null;
    }

    // ---- Rendering ----

    _startRenderLoop() {
      const tick = (now) => {
        this._updateAnimation(now);
        this._render(now);
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }

    _updateAnimation(now) {
      if (!this.animation) return;
      const anim = this.animation;
      const elapsed = now - anim.segStart;
      if (elapsed >= anim.segDur) {
        this.sound.playHop(anim.segIndex);
        anim.segIndex++;
        if (anim.segIndex >= anim.path.length - 1) {
          const done = anim.onDone;
          this.animation = null;
          done();
        } else {
          anim.segStart = now;
        }
      }
    }

    _render(now) {
      const ctx = this.ctx;
      const { size, cx, cy, scale, holeRadius, marbleRadius } = this.layout;
      ctx.clearRect(0, 0, size, size);

      // 1) Draw octagonal/circular handcrafted wooden board base
      this._drawWoodBoard(ctx, cx, cy, scale);

      // 2) Draw subtle connection grid lines
      this._drawGridLines(ctx);

      // 3) Draw 6 star corner color accents
      this._drawStarZones(ctx, cx, cy, scale);

      // 4) Draw 121 recessed holes
      for (const cell of this.cells.values()) {
        const { x, y } = this._cellToPixel(cell);
        const isLastFrom = this.lastMove && this.lastMove.from === cell.key;
        const isLastTo = this.lastMove && this.lastMove.to === cell.key;

        ctx.beginPath();
        ctx.arc(x, y, holeRadius, 0, Math.PI * 2);
        ctx.fillStyle = '#3b281a';
        ctx.fill();

        // Inner shadow rim
        ctx.lineWidth = 1.2;
        ctx.strokeStyle = 'rgba(255, 224, 182, 0.18)';
        ctx.stroke();

        // Subtle marker for last move origin
        if (isLastFrom) {
          ctx.beginPath();
          ctx.arc(x, y, holeRadius * 0.52, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(245, 200, 120, 0.45)';
          ctx.fill();
        }
        if (isLastTo) {
          ctx.beginPath();
          ctx.arc(x, y, marbleRadius + 3.5, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(250, 210, 130, 0.6)';
          ctx.lineWidth = 2;
          ctx.stroke();
        }
      }

      // 5) Draw valid destination highlights
      const pulse = 0.5 + 0.5 * Math.sin(now * 0.006);
      for (const [destKey, path] of this.validMoves.entries()) {
        const pos = this._cellToPixel(this.cells.get(destKey));
        const isHover = destKey === this.hoverKey;
        const isHint = this.hintMove && this.hintMove.to === destKey;
        const isMultiHop = path.length > 2;

        ctx.beginPath();
        ctx.arc(pos.x, pos.y, holeRadius * (isHover ? 1.18 : 0.96), 0, Math.PI * 2);
        ctx.fillStyle = isHint
          ? `rgba(253, 224, 71, ${0.65 + 0.25 * pulse})`
          : isHover
            ? 'rgba(255, 236, 179, 0.92)'
            : isMultiHop
              ? `rgba(251, 191, 36, ${0.42 + 0.25 * pulse})`
              : `rgba(134, 239, 172, ${0.38 + 0.2 * pulse})`;
        ctx.fill();

        ctx.lineWidth = isHover || isHint ? 2.4 : 1.5;
        ctx.strokeStyle = isHint ? '#fef08a' : isMultiHop ? '#fcd34d' : '#bbf7d0';
        ctx.stroke();
      }

      // 6) Draw jump trajectory preview (for hovered destination or hint)
      let previewPath = null;
      if (this.hoverKey && this.validMoves.has(this.hoverKey)) {
        previewPath = this.validMoves.get(this.hoverKey);
      } else if (this.hintMove && this.selectedKey === this.hintMove.from) {
        previewPath = this.hintMove.path;
      }
      if (previewPath && previewPath.length >= 2) {
        this._drawPathPreview(ctx, previewPath);
      }

      // 7) Draw landing ripples
      for (let i = this.ripples.length - 1; i >= 0; i--) {
        const rp = this.ripples[i];
        const t = (now - rp.start) / rp.dur;
        if (t >= 1) {
          this.ripples.splice(i, 1);
          continue;
        }
        ctx.beginPath();
        ctx.arc(rp.x, rp.y, marbleRadius * (0.9 + t * 1.4), 0, Math.PI * 2);
        ctx.strokeStyle = rp.color;
        ctx.globalAlpha = 1 - t;
        ctx.lineWidth = 2.5 * (1 - t);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      // 8) Draw all stationary marbles
      for (const [k, ownerId] of this.board.entries()) {
        if (ownerId === null) continue;
        const cell = this.cells.get(k);
        const pos = this._cellToPixel(cell);
        const player = this.players[ownerId];
        const isSelected = k === this.selectedKey;
        const lift = isSelected ? 4 + pulse * 2.5 : 0;

        if (isSelected) {
          ctx.beginPath();
          ctx.arc(pos.x, pos.y, marbleRadius + 4.5 + pulse * 1.5, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(255, 240, 200, 0.9)';
          ctx.lineWidth = 2.5;
          ctx.stroke();
        }

        this._drawMarble(ctx, pos.x, pos.y - lift, marbleRadius, player, lift > 0 ? 1.08 : 1);
      }

      // 9) Draw animated hopping marble on top
      if (this.animation) {
        const anim = this.animation;
        const t = Math.min(1, (now - anim.segStart) / anim.segDur);
        const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

        const p0 = this._cellToPixel(this.cells.get(anim.path[anim.segIndex]));
        const p1 = this._cellToPixel(this.cells.get(anim.path[anim.segIndex + 1]));

        const x = p0.x + (p1.x - p0.x) * ease;
        const y = p0.y + (p1.y - p0.y) * ease;
        const hopHeight = Math.sin(t * Math.PI) * (scale * 0.65);

        // Ground shadow
        ctx.beginPath();
        ctx.ellipse(x, y + 3, marbleRadius * (1 - hopHeight * 0.008), marbleRadius * 0.65, 0, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
        ctx.fill();

        const player = this.players[anim.playerId];
        this._drawMarble(ctx, x, y - hopHeight, marbleRadius * (1 + Math.sin(t * Math.PI) * 0.12), player, 1);
      }
    }

    _drawWoodBoard(ctx, cx, cy, scale) {
      const outerR = scale * 7.85;
      const innerR = scale * 7.45;

      // Drop shadow
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
      ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
      ctx.shadowBlur = 32;
      ctx.shadowOffsetY = 12;
      const rimGrad = ctx.createRadialGradient(cx - outerR * 0.25, cy - outerR * 0.25, outerR * 0.2, cx, cy, outerR);
      rimGrad.addColorStop(0, '#7c5333');
      rimGrad.addColorStop(0.75, '#4e311d');
      rimGrad.addColorStop(1, '#311d10');
      ctx.fillStyle = rimGrad;
      ctx.fill();
      ctx.restore();

      // Inner warm oak surface
      ctx.beginPath();
      ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
      const faceGrad = ctx.createRadialGradient(cx - innerR * 0.2, cy - innerR * 0.25, innerR * 0.1, cx, cy, innerR);
      faceGrad.addColorStop(0, '#c89b6e');
      faceGrad.addColorStop(0.55, '#a8794e');
      faceGrad.addColorStop(1, '#855a34');
      ctx.fillStyle = faceGrad;
      ctx.fill();

      // Subtle bevel ring
      ctx.beginPath();
      ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 228, 190, 0.24)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    _drawStarZones(ctx, cx, cy, scale) {
      // Draw subtle translucent triangular tint under each of the 6 star corners
      const cornerTips = {
        0: [[4, -8], [1, -5], [4, -5]],
        1: [[8, -4], [5, -4], [5, -1]],
        2: [[4, 4], [4, 1], [1, 4]],
        3: [[-4, 8], [-1, 5], [-4, 5]],
        4: [[-8, 4], [-5, 4], [-5, 1]],
        5: [[-4, -4], [-4, -1], [-1, -4]],
      };

      for (const [cornerStr, pts] of Object.entries(cornerTips)) {
        const corner = Number(cornerStr);
        const theme = CORNER_THEMES[corner];
        const isActiveCorner = this.players.some((p) => p.corner === corner || p.targetCorner === corner);

        const pix = pts.map(([q, r]) => this._cellToPixel(this.cells.get(keyOf(q, r))));
        // Expand triangle slightly outward around its centroid so it frames the 10 holes cleanly
        const mX = (pix[0].x + pix[1].x + pix[2].x) / 3;
        const mY = (pix[0].y + pix[1].y + pix[2].y) / 3;

        ctx.beginPath();
        pix.forEach((p, idx) => {
          const ex = mX + (p.x - mX) * 1.32;
          const ey = mY + (p.y - mY) * 1.32;
          if (idx === 0) ctx.moveTo(ex, ey);
          else ctx.lineTo(ex, ey);
        });
        ctx.closePath();

        ctx.fillStyle = isActiveCorner ? theme.zone : 'rgba(60, 38, 22, 0.14)';
        ctx.fill();
        ctx.lineWidth = 1.4;
        ctx.strokeStyle = isActiveCorner ? theme.color + '55' : 'rgba(60, 38, 22, 0.18)';
        ctx.stroke();
      }
    }

    _drawGridLines(ctx) {
      ctx.save();
      ctx.strokeStyle = 'rgba(68, 42, 22, 0.24)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      // Only draw 3 positive directions to avoid duplicating edges
      const halfDirs = [[1, 0], [0, 1], [1, -1]];
      for (const cell of this.cells.values()) {
        const p1 = this._cellToPixel(cell);
        for (const [dq, dr] of halfDirs) {
          const neighbor = this.cells.get(keyOf(cell.q + dq, cell.r + dr));
          if (!neighbor) continue;
          const p2 = this._cellToPixel(neighbor);
          ctx.moveTo(p1.x, p1.y);
          ctx.lineTo(p2.x, p2.y);
        }
      }
      ctx.stroke();
      ctx.restore();
    }

    _drawPathPreview(ctx, path) {
      ctx.save();
      ctx.beginPath();
      for (let i = 0; i < path.length; i++) {
        const p = this._cellToPixel(this.cells.get(path[i]));
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.strokeStyle = 'rgba(254, 240, 138, 0.92)';
      ctx.lineWidth = 3;
      ctx.setLineDash([6, 5]);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();

      // Draw intermediate landing dots
      ctx.setLineDash([]);
      for (let i = 1; i < path.length - 1; i++) {
        const p = this._cellToPixel(this.cells.get(path[i]));
        ctx.beginPath();
        ctx.arc(p.x, p.y, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = '#fef08a';
        ctx.fill();
      }
      ctx.restore();
    }

    _drawMarble(ctx, x, y, radius, player, scaleMul = 1) {
      const r = radius * scaleMul;

      // Contact shadow
      ctx.beginPath();
      ctx.arc(x + 1.5, y + 3, r * 0.96, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
      ctx.fill();

      // Glass sphere radial gradient
      const grad = ctx.createRadialGradient(
        x - r * 0.32, y - r * 0.34, r * 0.08,
        x, y, r
      );
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.22, player.light);
      grad.addColorStop(0.65, player.color);
      grad.addColorStop(1, player.dark);

      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();

      // Subtle rim specular highlight
      ctx.beginPath();
      ctx.ellipse(x - r * 0.28, y - r * 0.32, r * 0.24, r * 0.14, -Math.PI / 5, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
      ctx.fill();
    }
  }

  window.addEventListener('DOMContentLoaded', () => {
    window.game = new ChineseCheckersGame();
  });
})();
