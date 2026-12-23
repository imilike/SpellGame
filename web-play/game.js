(() => {
  'use strict';

  const STORAGE_KEY = 'spell_game_pvz_g4_s1_save_v1';
  const ROWS = 8;
  const COLS = 20;
  // 8x20 epic battlefield centered cleanly over the turf area of all 10 custom AI backgrounds (1280x540)
  const GRID_X = 180;
  const GRID_Y = 122;
  const CELL_W = 46;
  const CELL_H = 44;
  const CANVAS_W = 1280;
  const CANVAS_H = 540;

  let CONFIG = null;
  let SAVE = null;
  // 3 difficulty levels: 'choice' (default easy: CN-EN translation), 'fill' (medium: fill blanks), 'spell' (hard: full spelling)
  let DIFFICULTY = 'choice';
  const SPRITES = {}; // key -> { canvas, flashCanvas, w, h, dataUrl }
  const UNIT_BGS = {}; // unitId -> Image
  let LAWN_BG = null;

  // Star Shop catalog: 17 awesome items purchasable permanently with Star Coins!
  const SHOP_ITEMS = [
    { id: 'garlic', name: '趣味大蒜', price: 1, kind: 'plant', desc: '僵尸咬一口熏晕换行！' },
    { id: 'wallnut', name: '坚果护盾墙', price: 1, kind: 'plant', desc: '超高血量挡住僵尸脚步！' },
    { id: 'potatomine', name: '土豆地雷', price: 1, kind: 'plant', desc: '3秒闪红灯就绪，踩上冲天炸飞！' },
    { id: 'cherrybomb', name: '樱桃炸弹', price: 2, kind: 'plant', desc: '3×3大范围爆裂清屏！' },
    { id: 'jalapeno', name: '火爆辣椒', price: 2, kind: 'plant', desc: '烈焰冲击波一键清整行！' },
    { id: 'snowpea', name: '寒冰射手', price: 2, kind: 'plant', desc: '冰霜减速僵尸55%！' },
    { id: 'chomper', name: '霸王大嘴花', price: 2, kind: 'plant', desc: '一口整个吞掉重甲僵尸！' },
    { id: 'squash', name: '愤怒窝瓜', price: 2, kind: 'plant', desc: '高高跳起一屁股压扁僵尸！' },
    { id: 'hypnoshroom', name: '魅惑蘑菇', price: 2, kind: 'plant', desc: '咬一口策反僵尸掉头打队友！' },
    { id: 'freeze_potion', name: '极寒冰冻药水', price: 2, kind: 'spell', emoji: '🧊', desc: '一键冰冻全屏僵尸8秒！' },
    { id: 'repeater', name: '双发豌豆', price: 3, kind: 'plant', desc: '双倍火力机关枪射手！' },
    { id: 'threepeater', name: '三线射手', price: 3, kind: 'plant', desc: '同时发射上中下3条跑道！' },
    { id: 'cactus', name: '穿透仙人掌', price: 3, kind: 'plant', desc: '尖刺贯穿整行所有僵尸！' },
    { id: 'torchwood', name: '火炬树桩', price: 3, kind: 'plant', desc: '点燃路过豌豆变双倍火球！' },
    { id: 'starfruit', name: '五角星星果', price: 3, kind: 'plant', desc: '5方向齐射旋转金星弹幕！' },
    { id: 'crown_wand', name: '皇冠进化魔棒', price: 3, kind: 'wand', emoji: '👑', desc: '点任意攻击植物直升Lv.3皇冠！' },
    { id: 'melonpult', name: '西瓜重炮', price: 4, kind: 'plant', desc: '范围溅射重创Boss神器！' },
  ];

  // ===================== SAVE MANAGER =====================
  function loadSave() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.units) {
          // Strictly enforce progression: Unit 1 unlocked, Unit N unlocked ONLY if Unit N-1 has 3 stars
          for (let i = 1; i <= 10; i++) {
            if (!parsed.units[i]) parsed.units[i] = { unlocked: i === 1, stars: 0, bestAccuracy: 0 };
            parsed.units[i].unlocked = i === 1 ? true : (parsed.units[i - 1].stars || 0) >= 3;
          }
          if (typeof parsed.starCoins !== 'number') {
            // Seed existing earned stars as initial spendable Star Coins!
            const sumStars = Object.values(parsed.units).reduce((s, u) => s + (u.stars || 0), 0);
            parsed.starCoins = sumStars;
          }
          if (!parsed.inventory) parsed.inventory = {};
          if (!parsed.unlockedItems) {
            // Migrate any previously bought inventory items into permanently unlocked items!
            parsed.unlockedItems = {};
            Object.keys(parsed.inventory).forEach((k) => {
              if (parsed.inventory[k] > 0) parsed.unlockedItems[k] = true;
            });
          }
          return parsed;
        }
      }
    } catch (_) {}
    const units = {};
    for (let i = 1; i <= 10; i++) {
      units[i] = { unlocked: i === 1, stars: 0, bestAccuracy: 0 };
    }
    return { units, totalStars: 0, starCoins: 0, inventory: {}, unlockedItems: {}, difficulty: 'choice', wordMastery: {} };
  }

  function recordWordMastery(word, mode) {
    if (!SAVE.wordMastery) SAVE.wordMastery = {};
    const key = word.en.toLowerCase();
    const cur = SAVE.wordMastery[key] || { count: 0, spelled: false };
    cur.count += 1;
    if (mode === 'spell') cur.spelled = true;
    SAVE.wordMastery[key] = cur;
    persistSave();
  }

  function getWordCardTier(en) {
    const rec = (SAVE.wordMastery && SAVE.wordMastery[en.toLowerCase()]) || { count: 0, spelled: false };
    if (rec.spelled || rec.count >= 6) return { tier: 'gold', badge: '👑 金卡', count: rec.count };
    if (rec.count >= 3) return { tier: 'silver', badge: '🥈 银卡', count: rec.count };
    if (rec.count >= 1) return { tier: 'bronze', badge: '🥉 铜卡', count: rec.count };
    return { tier: 'locked', badge: '🔒 未点亮', count: 0 };
  }

  function getGoldCardCount() {
    if (!CONFIG) return 0;
    let total = 0;
    CONFIG.units.forEach((u) => {
      u.words.forEach((w) => {
        if (getWordCardTier(w.en).tier === 'gold') total++;
      });
    });
    return total;
  }

  function persistSave() {
    SAVE.totalStars = Object.values(SAVE.units).reduce((s, u) => s + (u.stars || 0), 0);
    SAVE.difficulty = DIFFICULTY;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(SAVE));
    } catch (_) {}
  }

  function setDifficulty(diff) {
    if (!['choice', 'fill', 'spell'].includes(diff)) return;
    DIFFICULTY = diff;
    persistSave();
    syncDifficultyUI();
    if (battle.active && !battle.finished && battle.currentQuiz) {
      nextQuizQuestion(battle.currentQuiz.word);
    }
  }

  function syncDifficultyUI() {
    document.querySelectorAll('#map-diff-group .diff-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.diff === DIFFICULTY);
    });
    const bBtn = $('btn-battle-diff');
    if (bBtn) {
      const labels = {
        choice: '🟢 翻译',
        fill: '🟡 填空',
        spell: '🔴 拼写',
      };
      bBtn.textContent = labels[DIFFICULTY];
    }
  }

  function getMaxUnlockedUnit() {
    let max = 1;
    for (let i = 1; i <= 10; i++) {
      if (SAVE.units[i]?.unlocked) max = i;
    }
    return max;
  }

  // ===================== AUTO TRANSPARENT CHROMA CUTOUT =====================
  // Removes solid white background from edges via BFS flood-fill while keeping interior whites (eyes, teeth, helmets).
  function createCutoutSprite(img) {
    const maxDim = 240;
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));

    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, w, h);

    const imgData = ctx.getImageData(0, 0, w, h);
    const d = imgData.data;
    const visited = new Uint8Array(w * h);
    const queue = new Int32Array(w * h);
    let qHead = 0;
    let qTail = 0;

    const isNearWhite = (idx) => {
      const r = d[idx];
      const g = d[idx + 1];
      const b = d[idx + 2];
      const min = Math.min(r, g, b);
      const max = Math.max(r, g, b);
      return min >= 224 && max - min <= 26;
    };

    const enqueue = (x, y) => {
      const p = y * w + x;
      if (visited[p]) return;
      if (!isNearWhite(p * 4)) return;
      visited[p] = 1;
      queue[qTail++] = p;
    };

    for (let x = 0; x < w; x++) {
      enqueue(x, 0);
      enqueue(x, h - 1);
    }
    for (let y = 0; y < h; y++) {
      enqueue(0, y);
      enqueue(w - 1, y);
    }

    while (qHead < qTail) {
      const p = queue[qHead++];
      const x = p % w;
      const y = (p - x) / w;
      d[p * 4 + 3] = 0;

      if (x > 0) enqueue(x - 1, y);
      if (x < w - 1) enqueue(x + 1, y);
      if (y > 0) enqueue(x, y - 1);
      if (y < h - 1) enqueue(x, y + 1);
    }

    // Soft feather 1px fringe adjacent to transparent pixels
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const p = y * w + x;
        const a = d[p * 4 + 3];
        if (a === 0) continue;
        const r = d[p * 4];
        const g = d[p * 4 + 1];
        const b = d[p * 4 + 2];
        const lum = (r + g + b) / 3;
        if (lum > 208 && (d[(p - 1) * 4 + 3] === 0 || d[(p + 1) * 4 + 3] === 0 || d[(p - w) * 4 + 3] === 0 || d[(p + w) * 4 + 3] === 0)) {
          d[p * 4 + 3] = Math.round(a * 0.35);
        }
      }
    }

    ctx.putImageData(imgData, 0, 0);

    // Trim transparent bounding box
    let minX = w, minY = h, maxX = 0, maxY = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (d[(y * w + x) * 4 + 3] > 20) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    const tw = Math.max(1, maxX - minX + 1);
    const th = Math.max(1, maxY - minY + 1);
    const out = document.createElement('canvas');
    out.width = tw;
    out.height = th;
    out.getContext('2d').drawImage(c, minX, minY, tw, th, 0, 0, tw, th);

    // Pre-build white hit-flash silhouette
    const flash = document.createElement('canvas');
    flash.width = tw;
    flash.height = th;
    const fctx = flash.getContext('2d');
    fctx.drawImage(out, 0, 0);
    fctx.globalCompositeOperation = 'source-in';
    fctx.fillStyle = '#ffffff';
    fctx.fillRect(0, 0, tw, th);

    return { canvas: out, flashCanvas: flash, w: tw, h: th };
  }

  function loadImage(src) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }

  async function preloadArt() {
    const tasks = [];
    CONFIG.plants.forEach((p) => {
      tasks.push(
        loadImage(p.img).then((img) => {
          if (img) {
            const sp = createCutoutSprite(img);
            sp.dataUrl = sp.canvas.toDataURL('image/png');
            SPRITES['plant_' + p.id] = sp;
          }
        })
      );
    });
    Object.entries(CONFIG.zombies).forEach(([id, z]) => {
      tasks.push(
        loadImage(z.img).then((img) => {
          if (img) SPRITES['zombie_' + id] = createCutoutSprite(img);
        })
      );
    });
    tasks.push(
      loadImage('../assets/art/backgrounds/lawn_campus.webp').then((img) => {
        LAWN_BG = img;
      })
    );
    CONFIG.units.forEach((u) => {
      if (u.bg) {
        tasks.push(
          loadImage(u.bg).then((img) => {
            if (img) UNIT_BGS[u.id] = img;
          })
        );
      }
    });
    await Promise.all(tasks);
  }

  // ===================== UI HELPERS =====================
  const $ = (id) => document.getElementById(id);

  function showScreen(id) {
    document.querySelectorAll('.screen').forEach((s) => s.classList.remove('active'));
    $(id).classList.add('active');
  }

  function showToast(msg, ms = 2200) {
    const el = $('banner-toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove('show'), ms);
  }

  let _tipConfirmFn = null;
  function showGameTip(title, htmlBody, onConfirm) {
    $('tip-title').textContent = title;
    $('tip-body').innerHTML = htmlBody;
    _tipConfirmFn = onConfirm || null;
    $('tip-modal').classList.add('open');
  }

  function showTeachCard(word, combo, onDone) {
    const card = $('teach-card');
    if (!card) {
      if (onDone) onDone();
      return;
    }
    $('teach-cheer').textContent =
      combo >= 2 ? `🔥 ${combo}连击！恭喜你答对了！` : '🎉 恭喜你答对了！';
    $('teach-letters').textContent = word.en;
    $('teach-meaning').innerHTML = `<span class="teach-ph">${word.phonetic}</span>${word.cn}`;

    card.classList.add('show');
    clearTimeout(card._t);
    const hasMultiMeaning = /[；;]/.test(word.cn);
    const displayMs = hasMultiMeaning ? 5200 : 4200;
    card._t = setTimeout(() => {
      card.classList.remove('show');
      if (onDone) onDone();
    }, displayMs);
  }

  function updateMuteButtons() {
    const muted = window.SoundFX.muted;
    $('btn-mute-map').textContent = muted ? '🔇 声音关' : '🔊 声音开';
    $('btn-mute-battle').textContent = muted ? '🔇' : '🔊';
  }

  // ===================== MAP & ALMANAC =====================
  function renderMap() {
    $('total-stars').textContent = SAVE.totalStars;
    const scEl = $('star-coins');
    if (scEl) scEl.textContent = SAVE.starCoins || 0;
    const gcEl = $('gold-cards-count');
    if (gcEl) gcEl.textContent = getGoldCardCount();
    const grid = $('unit-grid');
    grid.innerHTML = '';

    CONFIG.units.forEach((u) => {
      const prog = SAVE.units[u.id] || { unlocked: u.id === 1, stars: 0, bestAccuracy: 0 };
      const card = document.createElement('div');
      card.className = 'unit-card' + (prog.unlocked ? '' : ' locked');

      const starsHtml = [1, 2, 3]
        .map((n) => `<span class="${prog.stars >= n ? '' : 'star-off'}">⭐</span>`)
        .join('');

      const wordsHtml = u.words
        .slice(0, 4)
        .map((w) => `<span class="word-chip">${w.icon} ${w.en}</span>`)
        .join('');

      const starDiffLabels = ['⭐ 1星·翻译 ▶', '⭐⭐ 2星·填空 ▶', '⭐⭐⭐ 3星·拼写 ▶', '👑 已满3星 · 重玩'];
      const nextActionText = prog.unlocked ? starDiffLabels[Math.min(3, prog.stars || 0)] : '🔒 需前关满3星';

      card.innerHTML = `
        <div class="unit-cover">
          <img src="${u.bg || '../assets/art/backgrounds/lawn_campus.webp'}" alt="${u.title}" loading="lazy" />
          <div class="unit-ribbon" style="background:${u.themeColor}">
            <span>${u.unitCode}${u.hasBoss ? ' · 👑 BOSS' : ''}</span>
            <span>${u.words.length} 词</span>
          </div>
        </div>
        <div class="unit-body">
          <div>
            <h3>${u.title}</h3>
            <div class="cn-sub">${u.cnTitle}</div>
            <div class="word-preview">${wordsHtml}</div>
          </div>
          <div class="unit-footer">
            <div class="stars-row">${starsHtml}</div>
            <span style="font-size:12px;font-weight:900;color:${prog.stars >= 3 ? '#2b8a3e' : '#b54708'};">
              ${nextActionText}
            </span>
          </div>
        </div>
        ${prog.unlocked ? '' : '<div class="lock-overlay">🔒</div>'}
      `;

      if (prog.unlocked) {
        card.addEventListener('click', () => openStageSelectModal(u));
      }
      grid.appendChild(card);
    });
  }

  function openStageSelectModal(unit) {
    const prog = SAVE.units[unit.id] || { unlocked: true, stars: 0 };
    const stars = prog.stars || 0;
    $('stage-select-title').textContent = `${unit.unitCode} · ${unit.title}`;
    $('stage-select-sub').textContent = `${unit.cnTitle}（已获得 ${stars} / 3 颗星，选择难度出战！）`;

    const listEl = $('stage-select-list');
    listEl.innerHTML = '';

    const tiers = [
      {
        tier: 1,
        diff: 'choice',
        title: '⭐ 1星 · 中英翻译（简单）',
        desc: '看中文听真人发音，四选一点出正确英文 · 通关奖励 +1⭐',
        unlocked: true,
        needText: '',
      },
      {
        tier: 2,
        diff: 'fill',
        title: '⭐⭐ 2星 · 拼读填空（中等）',
        desc: '按自然拼读补全音节块 · 通关奖励 +2⭐',
        unlocked: stars >= 1,
        needText: '🔒 需先过1星',
      },
      {
        tier: 3,
        diff: 'spell',
        title: '⭐⭐⭐ 3星 · 完全拼写（困难）',
        desc: '完整拼出整个单词 · 通关奖励 +3⭐ 并解锁下一单元',
        unlocked: stars >= 2,
        needText: '🔒 需先过2星',
      },
      {
        tier: 4,
        diff: 'endless',
        title: '♾️ 无限狂欢模式（三题混出 · 双倍僵尸）',
        desc: `翻译/填空/拼写随机混出，每杀20只奖+1⭐！最高纪录：${prog.bestEndlessKills || 0} 只`,
        unlocked: stars >= 3,
        needText: '🔒 需本关满3星',
        isEndless: true,
      },
    ];

    tiers.forEach((t) => {
      const cleared = !t.isEndless && stars >= t.tier;
      const isNext = !t.isEndless && stars + 1 === t.tier;
      const btn = document.createElement('button');
      btn.className =
        'stage-opt-btn' +
        (t.isEndless && t.unlocked ? ' endless' : isNext ? ' recommended' : cleared ? ' cleared' : '');
      btn.disabled = !t.unlocked;
      btn.innerHTML = `
        <div class="stage-opt-left">
          <h4>${t.title}</h4>
          <p>${t.desc}</p>
        </div>
        <div class="stage-opt-right">
          ${!t.unlocked ? t.needText : t.isEndless ? '♾️ 立即狂欢 ▶' : isNext ? '🔥 推荐挑战 ▶' : '✅ 已通关 · 重玩'}
        </div>
      `;
      if (t.unlocked) {
        btn.addEventListener('click', () => {
          $('stage-select-modal').classList.remove('open');
          startUnitBattle(unit.id, t.diff);
        });
      }
      listEl.appendChild(btn);
    });

    $('stage-select-modal').classList.add('open');
  }

  function openShop() {
    $('shop-coins').textContent = SAVE.starCoins || 0;
    const grid = $('shop-grid');
    grid.innerHTML = '';
    SHOP_ITEMS.forEach((item) => {
      const unlocked = Boolean(SAVE.unlockedItems && SAVE.unlockedItems[item.id]);
      const pCfg = CONFIG.plants.find((p) => p.id === item.id);
      const imgSrc = pCfg ? (SPRITES['plant_' + pCfg.id]?.dataUrl || pCfg.img) : null;
      const canBuy = !unlocked && (SAVE.starCoins || 0) >= item.price;

      const card = document.createElement('div');
      card.className = 'shop-item';
      card.style.borderColor = unlocked ? '#69db7c' : '#e7dcb8';
      card.style.background = unlocked ? '#f4fce3' : '#fff';
      card.innerHTML = `
        <div class="shop-item-head">
          ${imgSrc ? `<img src="${imgSrc}" alt="${item.name}" />` : `<div class="shop-emoji">${item.emoji}</div>`}
          <div>
            <h4>${item.name}</h4>
            <p>${item.desc}</p>
          </div>
        </div>
        <div class="shop-item-foot">
          <span class="shop-owned" style="color:${unlocked ? '#2b8a3e' : '#868e96'};">
            ${unlocked ? '✅ 已永久解锁' : '🔒 未解锁'}
          </span>
          ${
            unlocked
              ? `<span style="font-size:11px;font-weight:800;color:#2f9e44;">3连击可抽中</span>`
              : `<button class="btn ${canBuy ? 'btn-orange' : 'btn-ghost'}" style="padding:5px 10px;font-size:12px;${canBuy ? '' : 'color:#868e96;border-color:#ced4da;cursor:not-allowed;'}" ${canBuy ? '' : 'disabled'}>
                  ⭐ ${item.price} 解锁
                </button>`
          }
        </div>
      `;
      const buyBtn = card.querySelector('button');
      if (buyBtn && canBuy) {
        buyBtn.addEventListener('click', () => {
          SAVE.starCoins -= item.price;
          if (!SAVE.unlockedItems) SAVE.unlockedItems = {};
          SAVE.unlockedItems[item.id] = true;
          persistSave();
          window.SoundFX.playTreasure();
          renderMap();
          openShop();
        });
      }
      grid.appendChild(card);
    });
    $('shop-modal').classList.add('open');
  }

  function openAlmanac() {
    const maxUnlocked = getMaxUnlockedUnit();
    const grid = $('almanac-grid');
    grid.innerHTML = '';
    CONFIG.plants.forEach((p) => {
      const unlocked = p.unlockUnit <= maxUnlocked;
      const item = document.createElement('div');
      item.className = 'almanac-item';
      item.style.opacity = unlocked ? '1' : '0.52';
      const imgSrc = SPRITES['plant_' + p.id]?.dataUrl || p.img;
      item.innerHTML = `
        <img src="${imgSrc}" alt="${p.name}" style="${unlocked ? '' : 'filter:grayscale(1)'}" />
        <div>
          <h4>${p.name} <span style="font-size:12px;color:#e67700;">☀️${p.cost}</span></h4>
          <p>${unlocked ? p.desc : `通过 Unit ${p.unlockUnit - 1} 解锁`}</p>
        </div>
      `;
      grid.appendChild(item);
    });
    $('almanac-modal').classList.add('open');
  }

  function openFlashcards(activeUnitId = 1) {
    const tabsEl = $('flashcards-tabs');
    const gridEl = $('flashcards-grid');
    tabsEl.innerHTML = '';

    const renderUnitCards = (uid) => {
      tabsEl.querySelectorAll('.fc-tab').forEach((t) => {
        t.classList.toggle('active', Number(t.dataset.uid) === uid);
      });
      const unit = CONFIG.units.find((u) => u.id === uid) || CONFIG.units[0];
      gridEl.innerHTML = '';
      unit.words.forEach((w) => {
        const info = getWordCardTier(w.en);
        const card = document.createElement('div');
        card.className = 'fc-card ' + (info.tier === 'locked' ? '' : info.tier);
        card.innerHTML = `
          <span class="fc-badge">${info.badge}</span>
          <div class="fc-icon">${w.icon}</div>
          <div class="fc-en">${w.en}</div>
          <div class="fc-ph">${w.phonetic}</div>
          <div class="fc-cn">${w.cn}</div>
          <div class="fc-cnt">已答对 ${info.count} 次</div>
        `;
        card.addEventListener('click', () => window.SoundFX.speak(w.en));
        gridEl.appendChild(card);
      });
    };

    CONFIG.units.forEach((u) => {
      const btn = document.createElement('button');
      btn.className = 'fc-tab';
      btn.dataset.uid = u.id;
      btn.textContent = u.unitCode;
      btn.addEventListener('click', () => renderUnitCards(u.id));
      tabsEl.appendChild(btn);
    });

    renderUnitCards(activeUnitId);
    $('flashcards-modal').classList.add('open');
  }

  // ===================== BATTLE ENGINE =====================
  const battle = {
    active: false,
    unit: null,
    starStage: 1, // 1 = choice (翻译), 2 = fill (填空), 3 = spell (拼写), 4 = endless (无限三题混出)
    isEndless: false,
    rafId: null,
    lastTs: 0,
    time: 0,
    sun: 150,
    plantTokens: 0, // Earned +1 per correct English answer; required for attacking plants
    hintsLeft: 3, // Max 3 hints per level
    autoPlant: true, // Auto-deploy plant on weakest lane upon every correct answer
    aceCounts: {}, // itemId -> count of free manual uses earned via 3-combo!
    selectedAceItemId: null,
    selectedPlantId: null,
    shovelMode: false,
    cooldowns: {},
    plants: [],
    zombies: [],
    bullets: [],
    suns: [],
    particles: [],
    floats: [],
    orbs: [], // golden energy orbs flying from quiz dock to plants
    beams: [], // magic spell beams striking locked zombie
    meteors: [], // ultimate starlight rain meteors
    mowers: [],
    spawnedCount: 0,
    killedCount: 0,
    totalZombiesTarget: 40,
    bonusZombiesAdded: 0,
    lastAnswerTs: 0,
    spawnTimer: 1.5,
    skySunTimer: 4.5,
    shakeTime: 0,
    shakePower: 0,
    combo: 0,
    maxCombo: 0,
    ultCharge: 0,
    feverTimer: 0,
    totalAnswered: 0,
    totalCorrect: 0,
    totalWrong: 0,
    wrongWordsMap: {},
    wordDeck: [],
    wrongQueue: [],
    currentQuiz: null,
    lockedZombieId: null,
    spellTyped: [],
    fillTyped: [],
    slotWrongCount: 0,
    eliminatedBankIndices: [],
    slotErrorFlash: false,
    quizLocked: false,
    nextId: 1,
    finished: false,
    mouseGrid: null,
  };

  const canvas = $('game-canvas');
  const ctx = canvas.getContext('2d');

  function startUnitBattle(unitId, forcedDiff = null) {
    const unit = CONFIG.units.find((u) => u.id === unitId);
    if (!unit) return;

    const prog = SAVE.units[unitId] || { unlocked: true, stars: 0, bestAccuracy: 0 };
    const stageDiff = forcedDiff || (prog.stars === 0 ? 'choice' : prog.stars === 1 ? 'fill' : prog.stars === 2 ? 'spell' : 'endless');
    battle.isEndless = stageDiff === 'endless';
    DIFFICULTY = battle.isEndless ? 'choice' : stageDiff;
    battle.starStage = battle.isEndless ? 4 : stageDiff === 'choice' ? 1 : stageDiff === 'fill' ? 2 : 3;
    syncDifficultyUI();

    battle.active = true;
    battle.finished = false;
    battle.unit = unit;
    battle.time = 0;
    battle.sun = 175;
    battle.plantTokens = 0;
    battle.hintsLeft = 3;
    battle.aceCounts = {};
    battle.selectedAceItemId = null;
    battle.selectedPlantId = null;
    battle.shovelMode = false;
    battle.cooldowns = {};
    battle.plants = [];
    battle.zombies = [];
    battle.bullets = [];
    battle.suns = [];
    battle.particles = [];
    battle.floats = [];
    battle.orbs = [];
    battle.beams = [];
    battle.meteors = [];
    battle.spawnedCount = 0;
    battle.killedCount = 0;
    battle.totalZombiesTarget = unit.totalZombies;
    battle.bonusZombiesAdded = 0;
    battle.lastAnswerTs = performance.now();
    battle.spawnTimer = 1.0;
    battle.skySunTimer = 4.0;
    battle.shakeTime = 0;
    battle.combo = 0;
    battle.maxCombo = 0;
    battle.ultCharge = 0;
    battle.feverTimer = 0;
    battle.totalAnswered = 0;
    battle.totalCorrect = 0;
    battle.totalWrong = 0;
    battle.wrongWordsMap = {};
    battle.wordDeck = buildUnitWordDeck(unit);
    battle.wrongQueue = [];
    battle.lockedZombieId = null;
    battle.currentQuiz = null;
    battle.quizLocked = false;
    const ws = $('quiz-workspace');
    if (ws) ws.classList.remove('locked');
    const tc = $('teach-card');
    if (tc) tc.classList.remove('show');
    battle.mowers = Array.from({ length: ROWS }, (_, r) => ({
      row: r,
      x: GRID_X - 42,
      active: true,
      running: false,
    }));

    $('result-modal').classList.remove('open');
    showScreen('battle-screen');
    const stageNames = { 1: '⭐1星·翻译', 2: '⭐⭐2星·填空', 3: '⭐⭐⭐3星·拼写', 4: '♾️ 无限狂欢' };
    $('battle-unit-label').textContent = `${unit.unitCode} · ${stageNames[battle.starStage]}`;
    updateHUD();
    renderPlantCards();

    // Give a helpful starting sunflower on row 3 col 0 so action starts smoothly
    placePlant('sunflower', 3, 0, true);
    showToast(
      battle.isEndless
        ? `♾️ ${unit.unitCode} 无限狂欢开始！三题混出 · 双倍僵尸 · 尽情刷星星！`
        : `🌻 ${unit.unitCode} ${stageNames[battle.starStage]} 挑战开始！`,
      2600
    );

    // Show a unit word immediately so fast players can start answering right away without waiting
    nextQuizQuestion(pickUnitWord(0));

    battle.lastTs = performance.now();
    window.SoundFX.feverMode = false;
    window.SoundFX.startBGM();
    cancelAnimationFrame(battle.rafId);
    battle.rafId = requestAnimationFrame(gameLoop);
  }

  function stopBattle() {
    battle.active = false;
    window.SoundFX.feverMode = false;
    window.SoundFX.stopBGM();
    cancelAnimationFrame(battle.rafId);
  }

  function requiresQuizToken(cfg) {
    // Only attacking plants require answering a word; sun & defense (sunflower, wallnut, garlic) are free of quiz
    return !['sun', 'tank', 'garlic'].includes(cfg.role);
  }

  function renderPlantCards() {
    const wrap = $('plant-cards');
    wrap.innerHTML = '';

    // If player hasn't unlocked any shop items yet but earned a fallback Peashooter charge, show it first
    const displayList = [...SHOP_ITEMS];
    if ((battle.aceCounts['peashooter'] || 0) > 0) {
      displayList.unshift({ id: 'peashooter', name: '豌豆射手', price: 0, kind: 'plant', desc: '亲手补强任意一路！' });
    }

    displayList.forEach((item) => {
      const isFallbackPea = item.id === 'peashooter';
      const unlocked = isFallbackPea || Boolean(SAVE.unlockedItems && SAVE.unlockedItems[item.id]);
      const charges = battle.aceCounts[item.id] || 0;
      const pCfg = CONFIG.plants.find((p) => p.id === item.id);
      const imgSrc = pCfg ? (SPRITES['plant_' + pCfg.id]?.dataUrl || pCfg.img) : null;
      const canBuy = !unlocked && (SAVE.starCoins || 0) >= item.price;

      const card = document.createElement('div');
      card.className =
        'plant-card' +
        (unlocked ? '' : ' disabled') +
        (charges > 0 ? ' has-charges' : '') +
        (battle.selectedAceItemId === item.id && charges > 0 ? ' selected' : '');
      card.style.cursor = !unlocked || charges > 0 ? 'pointer' : 'default';
      card.title = !unlocked
        ? `🔒 点击花 ${item.price}⭐ 立即永久解锁【${item.name}】！`
        : charges > 0
        ? `🎁 已获得 ${charges} 次【${item.name}】：点击后直接点草坪亲手投放！`
        : `✅ 已解锁【${item.name}】：每连续答对 3 题有几率获得！`;
      card.innerHTML = `
        ${imgSrc ? `<img src="${imgSrc}" alt="${item.name}" />` : `<div style="font-size:26px;line-height:40px;">${item.emoji}</div>`}
        ${unlocked ? `<span class="charge-badge${charges > 0 ? '' : ' zero'}">${charges}</span>` : `<span class="card-cost" style="${canBuy ? 'background:#ffe066;color:#7d2e00;' : ''}">🔒${item.price}⭐</span>`}
      `;

      if (unlocked) {
        card.style.justifyContent = 'center';
        if (charges > 0) {
          card.addEventListener('click', () => {
            if (item.kind === 'spell' && item.id === 'freeze_potion') {
              battle.aceCounts[item.id] = Math.max(0, (battle.aceCounts[item.id] || 1) - 1);
              battle.selectedAceItemId = null;
              battle.selectedPlantId = null;
              window.SoundFX.playFever();
              showToast('🧊 释放极寒冰冻药水！全屏僵尸冰冻 8 秒！', 2400);
              battle.zombies.forEach((z) => {
                z.slowTimer = Math.max(z.slowTimer, 8.0);
                spawnParticles(z.x, z.y - 10, '#74c0fc', 14, 120);
                spawnFloat(z.x, z.y - 42, '🧊 冰冻!', '#a5d8ff', 15);
              });
              renderPlantCards();
              return;
            }
            if (battle.selectedAceItemId === item.id) {
              battle.selectedAceItemId = null;
              battle.selectedPlantId = null;
            } else {
              battle.selectedAceItemId = item.id;
              battle.selectedPlantId = item.kind === 'plant' ? item.id : null;
              showToast(
                item.kind === 'wand'
                  ? '👑 请点击草坪上任意一株攻击植物，直接升满 Lv.3 皇冠火焰形态！'
                  : `✨ 请点击草坪任意空位，亲手放下【${item.name}】！`,
                2000
              );
            }
            renderPlantCards();
          });
        }
      } else {
        card.addEventListener('click', () => {
          const coins = SAVE.starCoins || 0;
          if (coins < item.price) {
            window.SoundFX.playWrong();
            showToast(`⭐ 星星币不足（需 ${item.price}⭐，当前 ${coins}⭐）`, 1600);
            return;
          }
          SAVE.starCoins -= item.price;
          if (!SAVE.unlockedItems) SAVE.unlockedItems = {};
          SAVE.unlockedItems[item.id] = true;
          persistSave();
          window.SoundFX.playTreasure();
          renderPlantCards();
          updateHUD();
        });
      }
      wrap.appendChild(card);
    });
    syncCardStates();
  }

  function syncCardStates() {
    const bsc = $('battle-star-coins');
    if (bsc) bsc.textContent = SAVE.starCoins || 0;
  }

  function grantAceCard() {
    // Draw from all items permanently unlocked in the Star Shop! (Fallback to Peashooter if none bought yet)
    const unlockedShop = SHOP_ITEMS.filter((it) => SAVE.unlockedItems && SAVE.unlockedItems[it.id]);
    const chosenItem =
      unlockedShop.length > 0
        ? unlockedShop[Math.floor(Math.random() * unlockedShop.length)]
        : { id: 'peashooter', name: '豌豆射手', kind: 'plant' };
    battle.aceCounts[chosenItem.id] = (battle.aceCounts[chosenItem.id] || 0) + 1;
    renderPlantCards();
    showToast(`🎁 3连击奖励！获得【${chosenItem.name} ×1】，点顶部图标即可亲手使用！`, 2600);
  }

  function updateHUD() {
    $('sun-count').textContent = Math.floor(battle.sun);
    if (battle.isEndless) {
      $('wave-progress-text').textContent = `♾️ 已击杀 ${battle.killedCount}`;
      $('wave-fill').style.width = `${Math.min(100, ((battle.killedCount % 20) / 20) * 100)}%`;
    } else {
      const total = battle.totalZombiesTarget || battle.unit.totalZombies;
      $('wave-progress-text').textContent = `${battle.killedCount} / ${total}`;
      $('wave-fill').style.width = `${Math.min(100, (battle.killedCount / total) * 100)}%`;
    }

    $('combo-num').textContent = battle.combo;
    const cb = $('combo-badge');
    const fever = battle.feverTimer > 0;
    cb.classList.toggle('fever', fever);
    $('combo-lbl').textContent = fever ? 'FEVER 🔥' : 'COMBO';

    // Real-time accuracy & error rate stats
    const stats = getQuizStats();
    $('hud-correct').textContent = stats.correct;
    $('hud-wrong').textContent = stats.wrong;
    $('hud-acc').textContent = stats.total > 0 ? `${stats.accuracy}%` : '--';
    $('hud-err-rate').textContent = stats.total > 0 ? `${stats.errorRate}%` : '--';

    const ultBtn = $('btn-ult');
    if (ultBtn) {
      const ready = battle.ultCharge >= 10;
      ultBtn.disabled = !ready;
      ultBtn.classList.toggle('ready', ready);
      ultBtn.textContent = ready ? '⚡ 释放星光雨！' : `⚡ 星光雨 ${battle.ultCharge}/10`;
    }

    const hintBtn = $('btn-hint');
    if (hintBtn) {
      hintBtn.textContent = '🔊 再读一次';
      hintBtn.disabled = false;
      hintBtn.style.opacity = '1';
      hintBtn.style.cursor = 'pointer';
    }
    syncCardStates();
  }

  function placePlant(plantId, row, col, free = false) {
    if (battle.plants.some((p) => p.row === row && p.col === col)) return false;
    const cfg = CONFIG.plants.find((p) => p.id === plantId);
    if (!cfg) return false;
    if (!free) {
      if (requiresQuizToken(cfg) && battle.plantTokens <= 0) {
        showToast('📚 攻击植物需先答对 1 个单词获得种植次数！', 1800);
        return false;
      }
      if (battle.sun < cfg.cost || (battle.cooldowns[plantId] || 0) > 0) return false;
      battle.sun -= cfg.cost;
      if (requiresQuizToken(cfg)) {
        battle.plantTokens = Math.max(0, battle.plantTokens - 1);
      }
      battle.cooldowns[plantId] = cfg.cooldown;
    }

    const x = GRID_X + col * CELL_W + CELL_W / 2;
    const y = GRID_Y + row * CELL_H + CELL_H / 2;
    battle.plants.push({
      id: battle.nextId++,
      type: plantId,
      cfg,
      row,
      col,
      x,
      y,
      hp: cfg.hp,
      maxHp: cfg.hp,
      timer: cfg.role === 'sun' ? 4.5 : 0.4,
      phase: Math.random() * Math.PI * 2,
      recoil: 0,
      chargeGlow: 0,
      burstQueue: 0,
      burstDelay: 0,
      fuseTimer: cfg.role === 'bomb' ? 0.55 : cfg.role === 'rowbomb' ? 0.45 : 0,
      armTimer: cfg.role === 'mine' ? 3.0 : 0,
      chewTimer: 0,
      squashTimer: 0,
      squashTargetX: x,
      spawnPop: 1,
      hop: 0,
      level: 1, // Lv.1 -> Lv.2 ⭐ -> Lv.3 👑 Crown Evolution!
    });

    spawnParticles(x, y + 20, '#8ce99a', 10, 90);
    if (!free) {
      window.SoundFX.playPlant();
      battle.selectedPlantId = null;
    }
    updateHUD();
    return true;
  }

  function spawnZombie() {
    const unit = battle.unit;
    const idx = battle.spawnedCount;
    // Every normal unit ends with 1 Theme Boss; Endless spawns a Boss every 35 zombies (max 1 Boss alive at a time!)
    const hasAliveBoss = battle.zombies.some((z) => !z.hypnotized && z.cfg.isBoss && z.hp > 0);
    const isLastBoss = battle.isEndless
      ? !hasAliveBoss && idx > 0 && idx % 35 === 34
      : idx === battle.totalZombiesTarget - 1;
    let type = unit.zombiePool[Math.floor(Math.random() * unit.zombiePool.length)];
    if (idx < 2) type = 'basic';
    if (isLastBoss) {
      const bossMap = {
        1: 'cone', 2: 'sport', 3: 'bucket', 4: 'animal', 5: 'sport',
        6: 'bucket', 7: 'animal', 8: 'bucket', 9: 'animal', 10: 'boss',
      };
      type = bossMap[unit.id] || 'boss';
    }

    const cfg = CONFIG.zombies[type];
    const row = Math.floor(Math.random() * ROWS);
    const progress = idx / unit.totalZombies;
    const word = pickUnitWord(progress, isLastBoss);

    // Slight unit difficulty scaling + random lucky Treasure Zombie!
    const hpScale = 1 + (unit.id - 1) * 0.05;
    const baseHp = isLastBoss ? Math.max(950, cfg.hp * 2.2) : cfg.hp;
    const isLucky = !isLastBoss && idx >= 3 && idx % 7 === 3;
    const z = {
      id: battle.nextId++,
      type,
      cfg: isLastBoss ? { ...cfg, isBoss: true, armor: true } : cfg,
      row,
      x: CANVAS_W + 45,
      y: GRID_Y + row * CELL_H + CELL_H / 2,
      hp: Math.round(baseHp * hpScale),
      maxHp: Math.round(baseHp * hpScale),
      speed: (isLastBoss ? 12 : cfg.speed) * 0.78 * (1 + (unit.id - 1) * 0.02),
      word,
      phase: Math.random() * Math.PI * 2,
      hitFlash: 0,
      hitShake: 0,
      slowTimer: 0,
      garlicCooldown: 0,
      targetY: GRID_Y + row * CELL_H + CELL_H / 2,
      eating: false,
      armorBroken: false,
      isLucky,
      bossShield: isLastBoss ? 3 : 0, // 3-layer English magic shield!
      chatterTimer: 0,
    };

    battle.zombies.push(z);
    battle.spawnedCount++;

    if (isLastBoss) {
      showToast(`👑 本关终极护盾 Boss 降临！连续答对 3 个单词击碎护盾！`, 3600);
      spawnFloat(z.x - 95, z.y - 54, unit.id === 10 ? "🚀 I'm an astronaut!" : '🛡️ 3层魔法护盾!', '#ffe066', 18);
      triggerShake(0.45, 9);
      battle.lockedZombieId = z.id;
      if (!battle.currentQuiz) nextQuizQuestion(z.word);
    } else if (isLucky) {
      showToast('🎁 幸运宝箱僵尸出现！击败它狂掉 75 阳光！', 2400);
    } else if (battle.spawnedCount === Math.ceil(battle.totalZombiesTarget * 0.5)) {
      showToast('🚩 半程一大波英语僵尸来袭！', 2400);
    }

    // Never interrupt an active quiz question when a new zombie spawns; only lock target id
    if (!battle.lockedZombieId) {
      battle.lockedZombieId = z.id;
    }
    if (!battle.currentQuiz) {
      nextQuizQuestion(z.word);
    }
  }

  // Strict per-unit word deck: guarantees ONLY this unit's textbook words appear and every word gets covered!
  function buildUnitWordDeck(unit) {
    const t1 = unit.words.filter((w) => w.tier === 1).sort(() => Math.random() - 0.5);
    const t2 = unit.words.filter((w) => w.tier === 2).sort(() => Math.random() - 0.5);
    const t3 = unit.words.filter((w) => w.tier === 3).sort(() => Math.random() - 0.5);
    return [...t1, ...t2, ...t3];
  }

  function pickUnitWord(progress, hardOnly = false) {
    if (!hardOnly && battle.wrongQueue.length > 0 && Math.random() < 0.45) {
      return battle.wrongQueue.shift();
    }
    const words = battle.unit.words;
    if (hardOnly) {
      const hard = words.filter((w) => w.tier === 3);
      return hard[Math.floor(Math.random() * hard.length)] || words[words.length - 1];
    }
    if (battle.wordDeck.length === 0) {
      battle.wordDeck = buildUnitWordDeck(battle.unit);
    }
    return battle.wordDeck.shift();
  }

  function renderWaitingQuizUI() {
    battle.currentQuiz = null;
    $('quiz-mode-tag').textContent = `${battle.unit.unitCode} · 准备就绪`;
    $('quiz-cn').textContent = '👀 等待下一只英语僵尸登场…';
    $('quiz-phonetic').textContent = '趁现在点击上方卡片种植物、收集阳光吧！';
    $('spell-slots').innerHTML = '';
    $('quiz-buttons').innerHTML = '';
    $('btn-clear-spell').style.display = 'none';
  }

  // Phonics chunk groups for friendly natural-phonics fill-in-the-blank mode
  const PHONICS_GROUPS = [
    ['oo', 'ee', 'ea', 'ou'],
    ['ou', 'ow', 'au', 'oo'],
    ['ay', 'ai', 'ey', 'oy'],
    ['ar', 'er', 'or', 'ir'],
    ['er', 'ur', 'ir', 'ar'],
    ['or', 'ar', 'er', 'ur'],
    ['ch', 'sh', 'th', 'ck'],
    ['sh', 'ch', 'th', 'ph'],
    ['th', 'ch', 'sh', 'wh'],
    ['ph', 'th', 'sh', 'ch'],
    ['ing', 'ang', 'ong', 'ung'],
    ['igh', 'eigh', 'ain', 'air'],
    ['ee', 'ea', 'oo', 'ie'],
    ['ea', 'ee', 'ai', 'oa'],
    ['ck', 'ch', 'nk', 'ng'],
    ['all', 'ell', 'ill', 'oll'],
  ];

  function buildPhonicsFillQuestion(word) {
    const raw = word.en.toLowerCase();
    // 1. Try matching a phonics chunk (preferring index >= 1 to keep the first letter intact!)
    let matchStart = -1;
    let matchChunk = '';
    let matchGroup = null;

    for (const grp of PHONICS_GROUPS) {
      const target = grp[0];
      const idx = raw.indexOf(target, 1);
      if (idx >= 1 && target.length > matchChunk.length) {
        matchStart = idx;
        matchChunk = target;
        matchGroup = grp;
      }
    }

    // 2. Fallback: find a vowel at index >= 1 (keep first letter as anchor)
    if (matchStart === -1) {
      const vowels = ['a', 'e', 'i', 'o', 'u'];
      for (let i = 1; i < raw.length; i++) {
        if (vowels.includes(raw[i])) {
          matchStart = i;
          matchChunk = raw[i];
          matchGroup = [raw[i], ...vowels.filter((v) => v !== raw[i]).slice(0, 3)];
          break;
        }
      }
    }

    // 3. Final fallback for ultra-short words without inner vowels (e.g., "up"): blank index 1
    if (matchStart === -1) {
      matchStart = Math.min(1, raw.length - 1);
      matchChunk = raw[matchStart];
      const pool = ['a', 'e', 'i', 'o', 'u', 'p', 't', 'n', 'r'].filter((c) => c !== matchChunk);
      matchGroup = [matchChunk, ...pool.slice(0, 3)];
    }

    const prefix = raw.slice(0, matchStart);
    const suffix = raw.slice(matchStart + matchChunk.length);
    const bank = [...matchGroup].sort(() => Math.random() - 0.5);
    return {
      mode: 'fill',
      word,
      prefix,
      suffix,
      targetChunk: matchChunk,
      bank,
    };
  }

  // ===================== QUIZ ENGINE =====================
  function nextQuizQuestion(forcedWord = null) {
    // Prefer a visible alive zombie's word, or seamlessly pick the next unit word so players can keep answering non-stop!
    let targetZ = battle.zombies.find((z) => z.id === battle.lockedZombieId && z.hp > 0);
    if (!targetZ && battle.zombies.length > 0) {
      targetZ = battle.zombies.reduce((best, z) => (z.x < best.x ? z : best), battle.zombies[0]);
      battle.lockedZombieId = targetZ.id;
    }

    const word = forcedWord || (targetZ ? targetZ.word : pickUnitWord(battle.spawnedCount / battle.totalZombiesTarget));
    // Endless mode mixes all 3 question types randomly (choice / fill / spell)!
    const allModes = ['choice', 'fill', 'spell'];
    const mode = battle.isEndless ? allModes[Math.floor(Math.random() * allModes.length)] : DIFFICULTY;

    battle.spellTyped = [];
    battle.fillTyped = [];
    battle.slotWrongCount = 0;
    battle.eliminatedBankIndices = [];
    battle.slotErrorFlash = false;

    let q;
    if (mode === 'choice') {
      const others = battle.unit.words
        .filter((w) => w.en !== word.en)
        .sort(() => Math.random() - 0.5)
        .slice(0, 3);
      q = { mode, word, options: [word, ...others].sort(() => Math.random() - 0.5) };
    } else if (mode === 'fill') {
      q = buildPhonicsFillQuestion(word);
    } else {
      const chars = word.en.toLowerCase().split('');
      q = { mode: 'spell', word, chars, bank: [...chars].sort(() => Math.random() - 0.5) };
    }

    battle.currentQuiz = q;
    renderQuizUI();
    window.SoundFX.speak(word.en);
  }

  function renderQuizUI() {
    const q = battle.currentQuiz;
    if (!q) return;

    const modeNames = {
      choice: '选词',
      fill: '拼读填空',
      spell: '拼写',
    };
    $('quiz-mode-tag').textContent = modeNames[q.mode];
    $('quiz-cn').textContent = `${q.word.icon} ${q.word.cn}`;
    $('quiz-phonetic').textContent = `${q.word.phonetic}`;

    const slotsEl = $('spell-slots');
    const btnsEl = $('quiz-buttons');
    slotsEl.innerHTML = '';
    btnsEl.innerHTML = '';

    $('btn-clear-spell').style.display = q.mode === 'spell' ? 'block' : 'none';

    if (q.mode === 'choice') {
      q.options.forEach((opt) => {
        const b = document.createElement('button');
        b.className = 'choice-btn';
        b.textContent = opt.en;
        b.addEventListener('click', () => handleAnswer(opt.en === q.word.en, q.word));
        btnsEl.appendChild(b);
      });
      return;
    }

    // Friendly Phonics Chunk Fill Mode (Features 1 + 3 + 4, clean inline text for known prefix/suffix)
    if (q.mode === 'fill') {
      if (q.prefix) {
        const pre = document.createElement('span');
        pre.className = 'slot-text-part';
        pre.textContent = q.prefix;
        slotsEl.appendChild(pre);
      }

      const chunkSlot = document.createElement('div');
      const solved = battle.fillTyped.length > 0;
      chunkSlot.className =
        'slot-char chunk-slot ' +
        (solved ? 'locked-ok' : 'active-cursor') +
        (battle.slotErrorFlash ? ' slot-err' : '');
      if (solved) {
        chunkSlot.textContent = battle.fillTyped[0].ch;
      } else if (battle.slotWrongCount >= 2) {
        chunkSlot.innerHTML = `<span class="ghost-hint">${q.targetChunk[0]}…</span>`;
      } else {
        chunkSlot.textContent = '?';
      }
      slotsEl.appendChild(chunkSlot);

      if (q.suffix) {
        const suf = document.createElement('span');
        suf.className = 'slot-text-part';
        suf.textContent = q.suffix;
        slotsEl.appendChild(suf);
      }

      q.bank.forEach((chunk, bIdx) => {
        const eliminated = battle.eliminatedBankIndices.includes(bIdx);
        const b = document.createElement('button');
        b.className = 'letter-btn chunk-btn';
        b.textContent = chunk;
        b.disabled = eliminated || solved;
        b.addEventListener('click', () => {
          if (chunk === q.targetChunk) {
            battle.fillTyped = [{ ch: chunk, bIdx }];
            battle.slotErrorFlash = false;
            renderQuizUI();
            handleAnswer(true, q.word);
          } else {
            // Instant per-slot gentle rejection + auto-nudge after 2 misses!
            battle.slotWrongCount++;
            battle.slotErrorFlash = true;
            battle.eliminatedBankIndices.push(bIdx);
            window.SoundFX.playWrong();
            if (battle.slotWrongCount >= 2) {
              window.SoundFX.speak(q.word.en, { rate: 0.72 });
              showToast('🐢 慢速再听一遍，已帮你排除错误项！', 1600);
            }
            battle.totalAnswered++;
            battle.totalWrong++;
            battle.wrongWordsMap[q.word.en] = q.word;
            battle.combo = 0;
            if (battle.ultCharge < 10) battle.ultCharge = 0;
            updateHUD();
            renderQuizUI();
            setTimeout(() => {
              battle.slotErrorFlash = false;
              renderQuizUI();
            }, 300);
          }
        });
        btnsEl.appendChild(b);
      });
      return;
    }

    // Friendly Per-Slot Instant Feedback Full Spelling Mode:
    // Solved prefix merges into continuous bright-green text + 1 glowing cursor box + clean underscores for remaining letters!
    const activeIdx = battle.spellTyped.length;
    if (activeIdx > 0) {
      const prefixSpan = document.createElement('span');
      prefixSpan.className = 'slot-text-part solved-prefix';
      prefixSpan.textContent = battle.spellTyped.map((t) => t.ch).join('');
      slotsEl.appendChild(prefixSpan);
    }

    if (activeIdx < q.chars.length) {
      const curSlot = document.createElement('div');
      curSlot.className = 'slot-char active-cursor' + (battle.slotErrorFlash ? ' slot-err' : '');
      if (battle.slotWrongCount >= 2) {
        curSlot.innerHTML = `<span class="ghost-hint">${q.chars[activeIdx]}</span>`;
      } else {
        curSlot.textContent = '';
      }
      slotsEl.appendChild(curSlot);

      const remaining = q.chars.length - activeIdx - 1;
      for (let i = 0; i < remaining; i++) {
        const ul = document.createElement('span');
        ul.className = 'slot-underline';
        slotsEl.appendChild(ul);
      }
    }

    q.bank.forEach((ch, bIdx) => {
      const used = battle.spellTyped.some((t) => t.bIdx === bIdx);
      const b = document.createElement('button');
      b.className = 'letter-btn';
      b.textContent = ch;
      b.disabled = used;
      b.addEventListener('click', () => {
        const expected = q.chars[battle.spellTyped.length];
        if (ch === expected) {
          // Correct letter for current cursor slot: lock green & advance!
          window.SoundFX.speakLetter(ch);
          battle.spellTyped.push({ ch, bIdx });
          battle.slotWrongCount = 0;
          battle.slotErrorFlash = false;
          renderQuizUI();
          if (battle.spellTyped.length === q.chars.length) {
            handleAnswer(true, q.word);
          }
        } else {
          // Wrong letter: bounce ONLY current slot, keep all previously locked letters!
          battle.slotWrongCount++;
          battle.slotErrorFlash = true;
          window.SoundFX.playWrong();
          battle.totalAnswered++;
          battle.totalWrong++;
          battle.wrongWordsMap[q.word.en] = q.word;
          battle.combo = 0;
          if (battle.ultCharge < 10) battle.ultCharge = 0;
          if (battle.slotWrongCount >= 2) {
            window.SoundFX.speak(q.word.en, { rate: 0.72 });
            showToast(`💡 慢速重读！当前格提示已显示`, 1500);
          }
          updateHUD();
          renderQuizUI();
          setTimeout(() => {
            battle.slotErrorFlash = false;
            renderQuizUI();
          }, 300);
        }
      });
      btnsEl.appendChild(b);
    });
  }

  function handleAnswer(correct, word) {
    if (battle.quizLocked) return;
    battle.totalAnswered++;
    if (correct) {
      battle.quizLocked = true;
      const ws = $('quiz-workspace');
      if (ws) ws.classList.add('locked');

      battle.totalCorrect++;
      recordWordMastery(word, battle.currentQuiz ? battle.currentQuiz.mode : DIFFICULTY);
      battle.combo++;
      battle.maxCombo = Math.max(battle.maxCombo, battle.combo);
      battle.ultCharge = Math.min(10, battle.ultCharge + 1);
      battle.plantTokens++;
      const tkBox = $('token-box');
      if (tkBox) {
        tkBox.classList.add('pop');
        setTimeout(() => tkBox.classList.remove('pop'), 240);
      }
      window.SoundFX.playCorrect();
      window.SoundFX.speakBilingualTeach(word.en, word.cn);

      // All plants do a joyful cheer hop!
      battle.plants.forEach((p) => {
        p.hop = 1;
        if (p.cfg.role === 'sun') {
          spawnFloat(p.x, p.y - 24, '💛', '#ffe066', 14);
        }
      });

      // Reward sun + energy orbs to plants + direct magic beam strike on locked zombie!
      battle.sun += 25;
      launchQuizReward(word);

      // 3-Combo always grants a free unlocked Ace Item!
      if (battle.combo % 3 === 0) {
        grantAceCard();
      }

      // 80% deploy new plant on empty turf (100% priority if any lane with zombies has 0 defenders),
      // 20% evolve an existing plant!
      const hasUndefendedZombieLane = battle.zombies.some(
        (z) =>
          !z.hypnotized &&
          z.hp > 0 &&
          !battle.plants.some((p) => p.row === z.row && ['shooter', 'ice', 'splash', 'threepeater', 'pierce', 'starfruit'].includes(p.cfg.role))
      );
      const canEvolveNow =
        !hasUndefendedZombieLane &&
        battle.plants.filter((p) => ['shooter', 'ice', 'splash', 'threepeater', 'pierce', 'starfruit'].includes(p.cfg.role) && (p.level || 1) < 3).length >= 2;

      let evolved = false;
      if (canEvolveNow && Math.random() < 0.2) {
        evolved = tryEvolvePlant();
      }

      if (!evolved && battle.autoPlant) {
        autoDeployPlantOnWeakestLane();
      }

      if (battle.combo > 0 && battle.combo % 5 === 0) {
        battle.feverTimer = 6.5;
        window.SoundFX.feverMode = true;
        window.SoundFX.playFever();
        triggerComboMysteryBox();
        triggerShake(0.3, 6);
      }

      // Dynamic pacing: if player answers fast (< 4s) or builds combos, send more zombies faster!
      const nowTs = performance.now();
      const fastAnswer = nowTs - battle.lastAnswerTs < 4200;
      battle.lastAnswerTs = nowTs;
      if ((fastAnswer || battle.combo >= 3) && battle.spawnedCount < battle.totalZombiesTarget - 1) {
        battle.spawnTimer = Math.min(battle.spawnTimer, 0.75);
        if (fastAnswer && battle.bonusZombiesAdded < 25 && battle.combo % 2 === 0) {
          battle.totalZombiesTarget++;
          battle.bonusZombiesAdded++;
        }
      }

      updateHUD();
      // Rotate word on locked zombie if still alive
      const z = battle.zombies.find((item) => item.id === battle.lockedZombieId);
      if (z) {
        z.word = pickUnitWord(battle.spawnedCount / battle.totalZombiesTarget);
      }
      // Keep quiz locked until the big teaching card finishes displaying, then unlock & load next word!
      showTeachCard(word, battle.combo, () => {
        battle.quizLocked = false;
        const ws = $('quiz-workspace');
        if (ws) ws.classList.remove('locked');
        if (battle.active && !battle.finished) nextQuizQuestion();
      });
    } else {
      battle.totalWrong++;
      battle.wrongWordsMap[word.en] = word;
      battle.combo = 0;
      if (battle.ultCharge < 10) battle.ultCharge = 0;
      if (!battle.wrongQueue.some((w) => w.en === word.en)) {
        battle.wrongQueue.push(word);
      }
      window.SoundFX.playWrong();
      window.SoundFX.speak(word.en);

      const ws = $('quiz-workspace');
      ws.classList.remove('shake');
      void ws.offsetWidth;
      ws.classList.add('shake');

      // Reset typed letters so kid can retry immediately without frustration
      battle.spellTyped = [];
      battle.fillTyped = [];
      renderQuizUI();
      updateHUD();
    }
  }

  // Plant Evolution: Lv.1 -> Lv.2 ⭐ -> Lv.3 👑 Crown Flame Form!
  function tryEvolvePlant() {
    const candidates = battle.plants.filter(
      (p) => ['shooter', 'ice', 'splash'].includes(p.cfg.role) && (p.level || 1) < 3
    );
    if (candidates.length === 0) return false;
    candidates.sort((a, b) => (a.level || 1) - (b.level || 1));
    const p = candidates[0];
    p.level = (p.level || 1) + 1;
    p.chargeGlow = 1.6;
    p.spawnPop = 1;
    p.hp = p.maxHp;
    window.SoundFX.playTreasure();
    spawnParticles(p.x, p.y - 10, '#ffd43b', 24, 170);
    spawnParticles(p.x, p.y - 10, '#ff6b6b', 12, 130);
    const title = p.level === 3 ? '👑 进化 Lv.3 皇冠形态!' : '⭐ 进化 Lv.2 精锐!';
    spawnFloat(p.x, p.y - 38, title, '#ffe066', 16);
    showToast(`✨ 3连击进化！${p.cfg.name}升级为 ${p.level === 3 ? '👑皇冠火焰形态' : '⭐精锐形态'}！`, 2400);
    return true;
  }

  // 5-Combo Mystery Box Surprise!
  function triggerComboMysteryBox() {
    const roll = Math.floor(Math.random() * 3);
    if (roll === 0) {
      // Freeze all zombies for 6s
      showToast('🎁 5连击盲盒：❄️ 极寒风暴！全场僵尸冰冻 6 秒！', 2800);
      battle.zombies.forEach((z) => {
        z.slowTimer = 6.0;
        spawnParticles(z.x, z.y - 10, '#74c0fc', 12, 110);
        spawnFloat(z.x, z.y - 44, '❄️ 冰冻!', '#a5d8ff', 15);
      });
    } else if (roll === 1) {
      // Flame sweep most dangerous row
      let targetRow = 0;
      let minX = 99999;
      battle.zombies.forEach((z) => {
        if (z.x < minX) { minX = z.x; targetRow = z.row; }
      });
      showToast(`🎁 5连击盲盒：🌶️ 烈焰火龙横扫第 ${targetRow + 1} 路！`, 2800);
      window.SoundFX.playExplosion();
      const rowY = GRID_Y + targetRow * CELL_H + CELL_H / 2;
      for (let c = 0; c < COLS; c += 2) {
        spawnParticles(GRID_X + c * CELL_W + 20, rowY, '#ff5722', 8, 160);
        spawnParticles(GRID_X + c * CELL_W + 20, rowY, '#ffd43b', 5, 120);
      }
      battle.zombies.forEach((z) => {
        if (z.row === targetRow) damageZombie(z, 260, true, false, false);
      });
    } else {
      // Golden sun rain +150
      showToast('🎁 5连击盲盒：☀️ 黄金阳光雨 +150 阳光！', 2800);
      window.SoundFX.playTreasure();
      for (let i = 0; i < 6; i++) {
        const sx = GRID_X + 80 + i * 140;
        const sy = GRID_Y + 80 + (i % 3) * 70;
        spawnSun(sx, -20 - i * 25, sy, 25);
      }
    }
  }

  // Pure Quiz Auto-Deploy AI:
  // 1) Prioritize a lane WITH zombies -> randomly spawn an affordable unlocked ATTACK plant
  // 2) If no attack plant is affordable -> randomly spawn an affordable DEFENSE plant (wallnut/garlic)
  // 3) If sun is still not enough (< 50) -> FREE Sunflower without deducting any sun/energy!
  function autoDeployPlantOnWeakestLane() {
    const maxUnlocked = Math.max(getMaxUnlockedUnit(), battle.unit.id);
    const unlockedPlants = CONFIG.plants.filter((p) => p.unlockUnit <= maxUnlocked);

    const findEmptyCell = (row, colMin, colMax) => {
      for (let c = colMin; c <= colMax; c++) {
        if (!battle.plants.some((p) => p.row === row && p.col === c)) return c;
      }
      return -1;
    };

    // Prioritize lanes with active zombies (most urgent first), fallback to least-defended lane
    const laneScores = [];
    for (let r = 0; r < ROWS; r++) {
      const laneZombies = battle.zombies.filter((z) => z.row === r && z.hp > 0);
      const laneAttackers = battle.plants.filter(
        (p) => p.row === r && ['shooter', 'ice', 'splash'].includes(p.cfg.role)
      ).length;
      let score = -laneAttackers * 120;
      if (laneZombies.length > 0) {
        const closestX = Math.min(...laneZombies.map((z) => z.x));
        const closeness = Math.max(0, CANVAS_W - closestX);
        score += 500 + closeness + laneZombies.length * 90;
        if (laneAttackers === 0) score += 450;
      }
      laneScores.push({ row: r, score, hasZombie: laneZombies.length > 0 });
    }
    laneScores.sort((a, b) => b.score - a.score);

    // 1. Auto-deploy basic Peashooter on the most urgent zombie lane (saving special unlocked plants for 3-combo manual Ace Cards!)
    const basicShooter = unlockedPlants.find((p) => p.id === 'peashooter');
    if (basicShooter && battle.sun >= basicShooter.cost) {
      for (const lane of laneScores) {
        const laneZombies = battle.zombies.filter((z) => z.row === lane.row && z.hp > 0);
        const minZCol = laneZombies.length > 0
          ? Math.floor((Math.min(...laneZombies.map((z) => z.x)) - GRID_X) / CELL_W) - 1
          : 12;
        const safeMaxCol = Math.max(0, Math.min(12, minZCol));
        let col = findEmptyCell(lane.row, 2, safeMaxCol);
        if (col === -1) col = findEmptyCell(lane.row, 0, safeMaxCol);
        if (col === -1) col = findEmptyCell(lane.row, 0, COLS - 2);
        if (col !== -1) {
          battle.sun -= basicShooter.cost;
          if (placePlant(basicShooter.id, lane.row, col, true)) {
            const px = GRID_X + col * CELL_W + CELL_W / 2;
            const py = GRID_Y + lane.row * CELL_H + CELL_H / 2;
            window.SoundFX.playPlant();
            spawnParticles(px, py, '#69db7c', 18, 145);
            spawnParticles(px, py, '#ffe066', 12, 120);
            spawnFloat(px, py - 30, `⚔️ 自动出战：${basicShooter.name}!`, '#b2f2bb', 14);
            updateHUD();
            return;
          }
        }
      }
    }

    // 2. If not enough sun for Peashooter (< 100): FREE Sunflower without deducting any sun/energy!
    const sunOrder = Array.from({ length: ROWS }, (_, r) => r).sort((a, b) => {
      const sa = battle.plants.filter((p) => p.row === a && p.cfg.role === 'sun').length;
      const sb = battle.plants.filter((p) => p.row === b && p.cfg.role === 'sun').length;
      return sa - sb;
    });
    for (const r of sunOrder) {
      const col = findEmptyCell(r, 0, 3) !== -1 ? findEmptyCell(r, 0, 3) : findEmptyCell(r, 0, COLS - 2);
      if (col !== -1 && placePlant('sunflower', r, col, true)) {
        const px = GRID_X + col * CELL_W + CELL_W / 2;
        const py = GRID_Y + r * CELL_H + CELL_H / 2;
        window.SoundFX.playPlant();
        spawnParticles(px, py, '#ffd43b', 16, 130);
        spawnFloat(px, py - 30, '🌻 免费赠送向日葵!', '#ffe066', 14);
        updateHUD();
        return;
      }
    }
  }

  function launchQuizReward(word) {
    // 1. Golden energy orb to a shooter or sunflower
    const shooters = battle.plants.filter((p) => ['shooter', 'ice', 'splash'].includes(p.cfg.role));
    const targetPlant = shooters[Math.floor(Math.random() * shooters.length)] || battle.plants[0];
    if (targetPlant) {
      battle.orbs.push({
        sx: CANVAS_W * 0.5,
        sy: CANVAS_H - 12,
        tx: targetPlant.x,
        ty: targetPlant.y,
        t: 0,
        plantId: targetPlant.id,
      });
    }

    // 2. Direct English Magic Beam Strike on locked zombie!
    const z = battle.zombies.find((item) => item.id === battle.lockedZombieId) || battle.zombies[0];
    if (z) {
      const dmg = battle.currentQuiz.mode === 'spell' ? 125 : battle.currentQuiz.mode === 'fill' ? 95 : 75;
      battle.beams.push({
        sx: CANVAS_W * 0.5,
        sy: CANVAS_H - 6,
        tx: z.x,
        ty: z.y - 10,
        life: 0.34,
        maxLife: 0.34,
      });
      // Break 1 Boss Magic Shield layer on correct answer!
      if (z.bossShield > 0) {
        z.bossShield--;
        triggerShake(0.35, 9);
        window.SoundFX.playExplosion();
        spawnParticles(z.x, z.y - 16, '#4dabf7', 26, 200);
        spawnParticles(z.x, z.y - 16, '#ffd43b', 18, 160);
        if (z.bossShield > 0) {
          spawnFloat(z.x, z.y - 62, `💥 破盾！剩余 ${z.bossShield} 层`, '#74c0fc', 19);
          showToast(`💥 敲碎 1 层 Boss 护盾！还剩 ${z.bossShield} 层！`, 2000);
        } else {
          spawnFloat(z.x, z.y - 66, '🔥 护盾全破！总攻秒杀！', '#ffd43b', 20);
          showToast('🔥 Boss 魔法护盾全破！全场植物集火总攻！', 2600);
          battle.plants.forEach((p) => {
            if (['shooter', 'ice', 'splash'].includes(p.cfg.role)) {
              p.burstQueue += 3;
              p.burstDelay = 0.05;
            }
          });
        }
        damageZombie(z, dmg, true, false, true);
      } else {
        damageZombie(z, dmg, true, false, true);
        spawnFloat(z.x, z.y - 58, `✨ ${word.en.toUpperCase()}! -${dmg}`, '#ffe066', 20);
      }
      spawnParticles(z.x, z.y - 10, '#ffd43b', 20, 175);
      spawnParticles(z.x, z.y - 10, '#ff6b6b', 8, 130);
    }
  }

  function triggerUltimateStarRain() {
    if (!battle.active || battle.finished || battle.ultCharge < 10) return;
    battle.ultCharge = 0;
    window.SoundFX.playFever();
    window.SoundFX.playExplosion();
    triggerShake(0.55, 11);
    showToast('🌠 超级大招：英语星光流星雨！全屏重创！', 2600);
    updateHUD();

    for (let i = 0; i < 16; i++) {
      const tx = GRID_X + 40 + Math.random() * (COLS * CELL_W - 80);
      const ty = GRID_Y + 25 + Math.random() * (ROWS * CELL_H - 50);
      battle.meteors.push({
        x: tx + 180,
        y: ty - 340 - i * 28,
        tx,
        ty,
        speed: 880 + Math.random() * 240,
        color: ['#ffd43b', '#ff6b6b', '#4dabf7', '#69db7c', '#da77f2'][i % 5],
      });
    }
    battle.zombies.forEach((z) => {
      damageZombie(z, 190, true, true);
      spawnFloat(z.x, z.y - 45, '🌠 -190!', '#ffd43b', 18);
    });
  }

  function getQuizStats() {
    const total = battle.totalAnswered;
    const correct = battle.totalCorrect;
    const wrong = battle.totalWrong;
    if (total === 0) {
      return { total: 0, correct: 0, wrong: 0, accuracy: 0, errorRate: 0 };
    }
    const accuracy = Math.round((correct / total) * 100);
    const errorRate = 100 - accuracy;
    return { total, correct, wrong, accuracy, errorRate };
  }

  function getAccuracy() {
    return getQuizStats().accuracy;
  }

  // ===================== COMBAT & EFFECTS =====================
  function triggerShake(dur, power) {
    battle.shakeTime = Math.max(battle.shakeTime, dur);
    battle.shakePower = Math.max(battle.shakePower, power);
  }

  function spawnParticles(x, y, color, count, speed = 110) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = speed * (0.35 + Math.random() * 0.85);
      battle.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 35,
        r: 3 + Math.random() * 4.5,
        color,
        life: 0.4 + Math.random() * 0.35,
        maxLife: 0.75,
        gravity: 220,
      });
    }
  }

  function spawnFloat(x, y, text, color = '#fff', size = 16) {
    battle.floats.push({ x, y, text, color, size, life: 0.95, maxLife: 0.95 });
  }

  function spawnSun(x, y, targetY, value = 25) {
    battle.suns.push({
      id: battle.nextId++,
      x,
      y,
      targetY,
      value,
      life: 10,
      autoDelay: 0.65,
      collecting: false,
      collectT: 0,
      sx: x,
      sy: y,
      rot: 0,
    });
  }

  function damageZombie(z, dmg, isCrit = false, slow = false, bypassShield = false) {
    if (!z || z.hp <= 0) return;
    let finalDmg = dmg;
    if (z.bossShield > 0 && !bypassShield) {
      finalDmg = Math.max(4, Math.round(dmg * 0.15));
      if (Math.random() < 0.25) {
        spawnFloat(z.x, z.y - 44, '🛡️ 护盾格挡', '#74c0fc', 12);
      }
    }
    z.hp -= finalDmg;
    z.hitFlash = 0.12;
    z.hitShake = 0.14;
    if (slow && z.slowTimer <= 0.1) {
      spawnFloat(z.x, z.y - 44, '🥶 So cold!', '#a5d8ff', 13);
    }
    if (slow) z.slowTimer = 3.8;

    if (z.cfg.armor && !z.armorBroken && z.hp < z.maxHp * 0.5) {
      z.armorBroken = true;
      spawnParticles(z.x, z.y - 26, '#ffa94d', 14, 150);
      spawnFloat(z.x, z.y - 44, '💥 破甲!', '#ff922b', 15);
    }

    if (!isCrit) {
      const showDmg = Math.max(1, Math.round(finalDmg));
      spawnFloat(z.x + (Math.random() * 18 - 9), z.y - 32, `-${showDmg}`, slow ? '#74c0fc' : '#ffffff', 14);
    }

    if (z.hp <= 0) {
      battle.killedCount++;
      spawnParticles(z.x, z.y, '#a9e34b', 18, 140);
      spawnParticles(z.x, z.y - 10, '#ffd43b', 10, 120);
      if (z.isLucky) {
        window.SoundFX.playTreasure();
        battle.ultCharge = Math.min(10, battle.ultCharge + 2);
        spawnFloat(z.x, z.y - 54, '🎁 宝箱大爆发 +75☀️!', '#ffd43b', 18);
        spawnParticles(z.x, z.y - 15, '#ff6b6b', 20, 180);
        spawnParticles(z.x, z.y - 15, '#ffd43b', 22, 190);
        for (let k = 0; k < 3; k++) {
          spawnSun(z.x + (k - 1) * 28, z.y - 18, z.y + 12, 25);
        }
      }
      if (battle.lockedZombieId === z.id) {
        // Silently retarget to next alive zombie WITHOUT refreshing or interrupting the current quiz word!
        const nextAlive = battle.zombies.find((item) => item.id !== z.id && item.hp > 0);
        battle.lockedZombieId = nextAlive ? nextAlive.id : null;
      }
      updateHUD();
    }
  }

  function firePlantBullet(p, isSuper = false) {
    p.recoil = 1;
    window.SoundFX.playShoot();
    const isIce = p.cfg.role === 'ice';
    const isSplash = p.cfg.role === 'splash';
    const isPierce = p.cfg.role === 'pierce';
    const isStar = p.cfg.role === 'starfruit';
    const isThree = p.cfg.role === 'threepeater';
    const lvl = p.level || 1;
    const lvlMult = lvl === 3 ? 1.85 : lvl === 2 ? 1.35 : 1.0;
    const isFlame = lvl === 3;
    const superShot = isSuper || isFlame;
    const dmg = Math.round((p.cfg.damage || 22) * lvlMult * (isSuper ? 1.35 : 1));

    if (isStar) {
      // 5-way Starfruit golden barrage!
      const dirs = [
        [1, 0],
        [0, -1],
        [0, 1],
        [0.72, -0.68],
        [0.72, 0.68],
      ];
      dirs.forEach(([dx, dy]) => {
        battle.bullets.push({
          row: p.row,
          x: p.x,
          y: p.y - 6,
          vx: dx * 390,
          vy: dy * 390,
          damage: dmg,
          isStar: true,
          isFlame,
          freeFlight: true,
          rot: 0,
        });
      });
      spawnParticles(p.x, p.y - 6, '#ffd43b', 10, 95);
      return;
    }

    if (isThree) {
      // Threepeater fires across row-1, row, row+1!
      [-1, 0, 1].forEach((dr) => {
        const targetRow = p.row + dr;
        if (targetRow < 0 || targetRow >= ROWS) return;
        const targetY = GRID_Y + targetRow * CELL_H + CELL_H / 2 - 8;
        battle.bullets.push({
          row: targetRow,
          x: p.x - 4,
          y: targetY,
          vx: isFlame ? 500 : 450,
          vy: 0,
          damage: dmg,
          isSuper: superShot,
          isFlame,
        });
      });
      spawnParticles(p.x + 18, p.y - 8, isFlame ? '#ff922b' : '#8ce99a', 8, 90);
      return;
    }

    // Lv.1 = 1 shot, Lv.2 = twin parallel shots, Lv.3 = triple fiery golden volley!
    // Spawn slightly left of plant center (p.x - 6) so point-blank zombies eating this plant are ALWAYS hit!
    const offsets = lvl === 3 ? [-12, 0, 12] : lvl === 2 ? [-6, 6] : [0];
    offsets.forEach((dy, idx) => {
      battle.bullets.push({
        row: p.row,
        x: p.x - 6 - idx * 6,
        y: p.y - 8 + dy,
        vx: isSplash ? 350 : isPierce ? 560 : isFlame ? 510 : 460,
        vy: 0,
        damage: dmg,
        isIce,
        isSplash,
        isPierce,
        hitIds: isPierce ? new Set() : null,
        isSuper: superShot,
        isFlame,
        splashDmg: Math.round((p.cfg.splash || 0) * lvlMult),
      });
    });
    spawnParticles(
      p.x + 26,
      p.y - 8,
      isFlame ? '#ff922b' : isIce ? '#74c0fc' : superShot ? '#ffe066' : '#8ce99a',
      isFlame ? 9 : 5,
      isFlame ? 105 : 70
    );
  }

  // ===================== MAIN LOOP =====================
  function gameLoop(ts) {
    if (!battle.active) return;
    const dt = Math.min(0.05, (ts - battle.lastTs) / 1000);
    battle.lastTs = ts;
    update(dt);
    render();
    battle.rafId = requestAnimationFrame(gameLoop);
  }

  function update(dt) {
    if (battle.finished) return;
    battle.time += dt;

    if (battle.shakeTime > 0) battle.shakeTime = Math.max(0, battle.shakeTime - dt);
    if (battle.feverTimer > 0) {
      battle.feverTimer = Math.max(0, battle.feverTimer - dt);
      if (Math.random() < 0.3) {
        spawnParticles(GRID_X + Math.random() * COLS * CELL_W, GRID_Y + Math.random() * ROWS * CELL_H, '#ffd43b', 1, 45);
      }
      if (battle.feverTimer === 0) {
        window.SoundFX.feverMode = false;
        updateHUD();
      }
    }

    // Cooldowns
    let cdChanged = false;
    for (const k of Object.keys(battle.cooldowns)) {
      if (battle.cooldowns[k] > 0) {
        battle.cooldowns[k] = Math.max(0, battle.cooldowns[k] - dt);
        cdChanged = true;
      }
    }
    if (cdChanged) syncCardStates();

    // Sky sun
    battle.skySunTimer -= dt;
    if (battle.skySunTimer <= 0) {
      battle.skySunTimer = 6.2;
      const sx = GRID_X + 40 + Math.random() * (COLS * CELL_W - 80);
      const sy = GRID_Y + 40 + Math.random() * (ROWS * CELL_H - 80);
      spawnSun(sx, -20, sy, 25);
    }

    // Spawn zombies (Endless mode = non-stop DOUBLE zombie waves!; normal mode = dynamic pacing)
    if (battle.isEndless || battle.spawnedCount < battle.totalZombiesTarget) {
      if (battle.zombies.length <= (battle.isEndless ? 3 : 1) && battle.spawnTimer > 0.75) {
        battle.spawnTimer = 0.75;
      }
      battle.spawnTimer -= dt;
      if (battle.spawnTimer <= 0) {
        spawnZombie();
        if (battle.isEndless) {
          // Double zombies in Endless mode (always spawn 2, occasional 3rd!)
          spawnZombie();
          if (Math.random() < 0.35) spawnZombie();
          const endlessInterval = Math.max(2.0, 3.6 - Math.min(1.4, battle.killedCount * 0.015));
          battle.spawnTimer = endlessInterval * (0.8 + Math.random() * 0.4);
        } else {
          // Fast players / mid-late waves get exciting double or triple zombie spawns!
          const extraChance = battle.combo >= 4 ? 0.55 : 0.30;
          if (battle.spawnedCount > 4 && battle.spawnedCount < battle.totalZombiesTarget - 2 && Math.random() < extraChance) {
            spawnZombie();
          }
          const baseInterval = Math.max(3.2, 5.6 - battle.unit.id * 0.18 - Math.min(1.6, battle.combo * 0.18));
          battle.spawnTimer = baseInterval * (0.75 + Math.random() * 0.4);
        }
      }
    }

    // Update plants
    const feverMult = battle.feverTimer > 0 ? 2.0 : 1.0;
    for (let i = battle.plants.length - 1; i >= 0; i--) {
      const p = battle.plants[i];
      p.phase += dt * 3.4;
      p.recoil = Math.max(0, p.recoil - dt * 5.5);
      p.chargeGlow = Math.max(0, p.chargeGlow - dt * 1.4);
      p.spawnPop = Math.max(0, p.spawnPop - dt * 4.5);
      p.hop = Math.max(0, (p.hop || 0) - dt * 3.8);

      if (p.cfg.role === 'bomb') {
        p.fuseTimer -= dt;
        if (p.fuseTimer <= 0) {
          window.SoundFX.playExplosion();
          triggerShake(0.42, 12);
          spawnParticles(p.x, p.y, '#ff6b6b', 34, 240);
          spawnParticles(p.x, p.y, '#ffd43b', 24, 190);
          battle.zombies.forEach((z) => {
            if (Math.abs(z.row - p.row) <= 1 && Math.abs(z.x - p.x) <= CELL_W * 2.8) {
              damageZombie(z, p.cfg.damage, true);
            }
          });
          battle.plants.splice(i, 1);
          continue;
        }
      } else if (p.cfg.role === 'rowbomb') {
        p.fuseTimer -= dt;
        if (p.fuseTimer <= 0) {
          window.SoundFX.playExplosion();
          triggerShake(0.4, 11);
          for (let c = 0; c < COLS; c++) {
            spawnParticles(GRID_X + c * CELL_W + 50, p.y, '#ff5722', 10, 180);
            spawnParticles(GRID_X + c * CELL_W + 50, p.y, '#ffd43b', 6, 130);
          }
          battle.zombies.forEach((z) => {
            if (z.row === p.row) damageZombie(z, p.cfg.damage, true);
          });
          battle.plants.splice(i, 1);
          continue;
        }
      } else if (p.cfg.role === 'mine') {
        if (p.armTimer > 0) {
          p.armTimer = Math.max(0, p.armTimer - dt);
        } else {
          const victim = battle.zombies.find(
            (z) => !z.hypnotized && z.row === p.row && z.hp > 0 && Math.abs(z.x - p.x) < 34
          );
          if (victim) {
            window.SoundFX.playExplosion();
            triggerShake(0.38, 10);
            spawnParticles(p.x, p.y, '#ff922b', 28, 220);
            spawnParticles(p.x, p.y, '#ffd43b', 18, 170);
            spawnFloat(p.x, p.y - 36, '💥 SPUDOW!', '#ffe066', 18);
            battle.zombies.forEach((z) => {
              if (!z.hypnotized && z.row === p.row && Math.abs(z.x - p.x) < 62) {
                damageZombie(z, p.cfg.damage || 900, true);
              }
            });
            battle.plants.splice(i, 1);
            continue;
          }
        }
      } else if (p.cfg.role === 'squash') {
        if (p.squashTimer > 0) {
          p.squashTimer -= dt;
          p.x += (p.squashTargetX - p.x) * Math.min(1, dt * 8);
          p.hop = Math.max(0, Math.sin((p.squashTimer / 0.48) * Math.PI) * 3.5);
          if (p.squashTimer <= 0) {
            window.SoundFX.playExplosion();
            triggerShake(0.38, 11);
            spawnParticles(p.x, p.y + 8, '#8ce99a', 26, 200);
            spawnFloat(p.x, p.y - 34, '💥 压扁!', '#b2f2bb', 19);
            battle.zombies.forEach((z) => {
              if (!z.hypnotized && z.row === p.row && Math.abs(z.x - p.x) < 60) {
                damageZombie(z, p.cfg.damage || 900, true);
              }
            });
            battle.plants.splice(i, 1);
            continue;
          }
        } else {
          const nearZ = battle.zombies.find(
            (z) => !z.hypnotized && z.row === p.row && z.hp > 0 && Math.abs(z.x - p.x) < CELL_W * 1.4
          );
          if (nearZ) {
            p.squashTimer = 0.48;
            p.squashTargetX = nearZ.x;
            spawnFloat(p.x, p.y - 36, '😠 Hmm?!', '#ffe066', 15);
          }
        }
      } else if (p.cfg.role === 'chomper') {
        if (p.chewTimer > 0) {
          p.chewTimer = Math.max(0, p.chewTimer - dt);
          p.phase += dt * 7.5;
        } else {
          const meal = battle.zombies.find(
            (z) => !z.hypnotized && z.row === p.row && z.hp > 0 && z.x > p.x - 16 && z.x < p.x + CELL_W * 1.65
          );
          if (meal) {
            p.recoil = 1;
            window.SoundFX.playPlant();
            spawnParticles(meal.x, meal.y, '#cc5de8', 18, 140);
            if (meal.cfg.isBoss) {
              damageZombie(meal, 260, true);
              spawnFloat(meal.x, meal.y - 40, '🌺 狠咬一口 -260!', '#e599f7', 16);
              p.chewTimer = 4.0;
            } else {
              damageZombie(meal, 9999, true);
              spawnFloat(p.x, p.y - 36, '😋 啊呜吞掉！', '#e599f7', 16);
              p.chewTimer = 8.0;
            }
          }
        }
      } else if (p.cfg.role === 'torch') {
        if (Math.random() < 0.25) {
          spawnParticles(p.x + (Math.random() * 14 - 7), p.y - 16, Math.random() < 0.5 ? '#ff922b' : '#ffd43b', 1, 45);
        }
      } else if (p.cfg.role === 'sun') {
        p.timer -= dt * feverMult;
        if (p.timer <= 0) {
          p.timer = 7.2;
          p.recoil = 0.8;
          spawnSun(p.x + (Math.random() * 24 - 12), p.y - 16, p.y + 18, 25);
        }
      } else if (['shooter', 'ice', 'splash', 'threepeater', 'pierce', 'starfruit'].includes(p.cfg.role)) {
        // Super burst queue from quiz answers
        if (p.burstQueue > 0) {
          p.burstDelay -= dt;
          if (p.burstDelay <= 0) {
            p.burstQueue--;
            p.burstDelay = 0.14;
            firePlantBullet(p, true);
          }
        }
        const hasTarget =
          p.cfg.role === 'starfruit'
            ? battle.zombies.some((z) => !z.hypnotized && z.hp > 0 && z.x < CANVAS_W + 20)
            : p.cfg.role === 'threepeater'
            ? battle.zombies.some((z) => !z.hypnotized && z.hp > 0 && Math.abs(z.row - p.row) <= 1 && z.x > p.x - 24 && z.x < CANVAS_W + 20)
            : battle.zombies.some((z) => !z.hypnotized && z.row === p.row && z.x > p.x - 28 && z.x < CANVAS_W + 20);
        if (hasTarget) {
          const lvlSpeed = (p.level || 1) === 3 ? 1.45 : (p.level || 1) === 2 ? 1.25 : 1.0;
          p.timer -= dt * feverMult * lvlSpeed;
          if (p.timer <= 0) {
            p.timer = p.cfg.fireRate || 1.6;
            firePlantBullet(p, battle.feverTimer > 0);
            if (p.cfg.shots === 2) {
              p.burstQueue = Math.max(p.burstQueue, 1);
              p.burstDelay = 0.16;
            }
          }
        }
      }

      if (p.hp <= 0) {
        spawnParticles(p.x, p.y, '#69db7c', 12, 100);
        battle.plants.splice(i, 1);
      }
    }

    // Update energy orbs from quiz dock
    for (let i = battle.orbs.length - 1; i >= 0; i--) {
      const o = battle.orbs[i];
      o.t += dt * 2.4;
      const t = Math.min(1, o.t);
      const cx = (o.sx + o.tx) / 2;
      const cy = Math.min(o.sy, o.ty) - 110;
      const x = (1 - t) * (1 - t) * o.sx + 2 * (1 - t) * t * cx + t * t * o.tx;
      const y = (1 - t) * (1 - t) * o.sy + 2 * (1 - t) * t * cy + t * t * o.ty;
      spawnParticles(x, y, '#ffe066', 1, 35);
      if (t >= 1) {
        const p = battle.plants.find((item) => item.id === o.plantId);
        if (p) {
          p.chargeGlow = 1;
          if (p.cfg.role === 'sun') {
            spawnSun(p.x, p.y - 12, p.y + 18, 25);
          } else if (['shooter', 'ice', 'splash'].includes(p.cfg.role)) {
            p.burstQueue += 3;
            p.burstDelay = 0.02;
          }
          spawnParticles(p.x, p.y, '#ffd43b', 14, 130);
        }
        battle.orbs.splice(i, 1);
      }
    }

    // Update bullets (including Torchwood ignition, Cactus piercing & Starfruit 5-way free flight!)
    for (let i = battle.bullets.length - 1; i >= 0; i--) {
      const b = battle.bullets[i];
      b.x += b.vx * dt;
      b.y += (b.vy || 0) * dt;
      if (b.isStar) b.rot = (b.rot || 0) + dt * 10;

      // Torchwood ignites passing regular peas into 2x Flame Fireballs!
      if (!b.isFlame && !b.isIce && !b.isStar && !b.isSplash && !b.isPierce) {
        const torch = battle.plants.find(
          (p) => p.cfg.role === 'torch' && p.row === b.row && Math.abs(p.x - b.x) < 22
        );
        if (torch) {
          b.isFlame = true;
          b.isSuper = true;
          b.damage = Math.round(b.damage * 2);
          spawnParticles(torch.x + 8, b.y, '#ff922b', 8, 90);
        }
      }

      if (b.isFlame && Math.random() < 0.7) {
        spawnParticles(b.x - 6, b.y, Math.random() < 0.5 ? '#ff5722' : '#ffd43b', 1, 40);
      } else if (b.isIce && Math.random() < 0.45) {
        spawnParticles(b.x, b.y, '#a5d8ff', 1, 30);
      }

      let hit = false;
      for (const z of battle.zombies) {
        if (z.hypnotized || z.hp <= 0) continue;
        const inRange = b.freeFlight
          ? Math.hypot(z.x - b.x, z.y - b.y) < 30
          : z.row === b.row && Math.abs(z.x - b.x) < 28;
        if (inRange) {
          if (b.isPierce && b.hitIds && b.hitIds.has(z.id)) continue;
          window.SoundFX.playHit();
          damageZombie(z, b.damage, b.isSuper, b.isIce);
          spawnParticles(b.x, b.y, b.isIce ? '#74c0fc' : b.isStar ? '#ffd43b' : b.isPierce ? '#38d9a9' : b.isSplash ? '#51cf66' : '#a9e34b', 7, 90);
          if (b.isSplash) {
            battle.zombies.forEach((oz) => {
              if (!oz.hypnotized && oz.id !== z.id && Math.abs(oz.row - z.row) <= 1 && Math.abs(oz.x - z.x) < CELL_W * 2.2) {
                damageZombie(oz, b.splashDmg, false, false);
              }
            });
          }
          if (b.isPierce) {
            b.hitIds.add(z.id);
          } else {
            hit = true;
            break;
          }
        }
      }
      if (hit || b.x > CANVAS_W + 40 || b.x < -40 || b.y < -40 || b.y > CANVAS_H + 40) {
        battle.bullets.splice(i, 1);
      }
    }

    // Update zombies
    for (let i = battle.zombies.length - 1; i >= 0; i--) {
      const z = battle.zombies[i];
      if (z.hp <= 0) {
        battle.zombies.splice(i, 1);
        continue;
      }
      z.hitFlash = Math.max(0, z.hitFlash - dt);
      z.hitShake = Math.max(0, z.hitShake - dt);
      z.slowTimer = Math.max(0, z.slowTimer - dt);
      z.garlicCooldown = Math.max(0, (z.garlicCooldown || 0) - dt);

      // Smooth lane transition when diverted by Garlic
      if (z.targetY !== undefined && Math.abs(z.targetY - z.y) > 0.5) {
        z.y += (z.targetY - z.y) * Math.min(1, dt * 10);
      }

      const speedMult = z.slowTimer > 0 ? 0.45 : 1.0;
      if (z.slowTimer > 0 && Math.random() < 0.15) {
        spawnParticles(z.x + (Math.random() * 30 - 15), z.y - 10, '#d0ebff', 1, 25);
      }

      // Hypnotized zombie marches RIGHT and bites enemy zombies!
      if (z.hypnotized) {
        const enemyZ = battle.zombies.find(
          (oz) => !oz.hypnotized && oz.row === z.row && oz.hp > 0 && Math.abs(oz.x - z.x) < 32
        );
        if (enemyZ) {
          z.eating = true;
          z.phase += dt * 7.5;
          z.biteTimer = (z.biteTimer || 0) - dt;
          if (z.biteTimer <= 0) {
            z.biteTimer = 0.35;
            damageZombie(enemyZ, 22, false);
            z.hp -= 10;
            spawnParticles(enemyZ.x, enemyZ.y - 10, '#f783ac', 4, 70);
          }
        } else {
          z.eating = false;
          z.phase += dt * 4.5;
          z.x += z.speed * 1.15 * dt;
          if (z.x > CANVAS_W + 60) {
            battle.zombies.splice(i, 1);
          }
        }
        continue;
      }

      // Check eating plant
      const blockingPlant = battle.plants.find(
        (p) => p.row === z.row && p.cfg.role !== 'mine' && p.x < z.x + 8 && z.x - p.x < 30
      );
      if (blockingPlant) {
        if (blockingPlant.cfg.role === 'hypno' && !z.cfg.isBoss) {
          // Hypno-shroom turns zombie into a pink ally marching right!
          blockingPlant.hp = 0;
          z.hypnotized = true;
          z.eating = false;
          z.hp = Math.max(z.hp, 220);
          battle.killedCount++; // Count hypnotized zombie as defeated for level progress!
          if (battle.lockedZombieId === z.id) {
            const nextAlive = battle.zombies.find((item) => !item.hypnotized && item.id !== z.id && item.hp > 0);
            battle.lockedZombieId = nextAlive ? nextAlive.id : null;
          }
          window.SoundFX.playTreasure();
          spawnParticles(z.x, z.y - 14, '#f783ac', 22, 140);
          spawnFloat(z.x, z.y - 44, '💖 被魅惑反水！', '#faa2c1', 16);
          updateHUD();
          continue;
        } else if (blockingPlant.cfg.role === 'garlic' && z.garlicCooldown <= 0) {
          // Garlic diverts zombie to an adjacent lane!
          z.garlicCooldown = 1.4;
          blockingPlant.hp -= 50;
          blockingPlant.recoil = 1;
          let nextRow = z.row;
          if (z.row === 0) nextRow = 1;
          else if (z.row === ROWS - 1) nextRow = ROWS - 2;
          else nextRow = z.row + (Math.random() < 0.5 ? -1 : 1);
          z.row = nextRow;
          z.targetY = GRID_Y + nextRow * CELL_H + CELL_H / 2;
          z.eating = false;
          z.hitShake = 0.25;
          window.SoundFX.playGarlic();
          spawnParticles(blockingPlant.x + 14, blockingPlant.y - 6, '#94d82d', 14, 110);
          spawnParticles(z.x, z.y - 16, '#d8f5a2', 10, 95);
          spawnFloat(z.x, z.y - 46, '🤢 Stinky! 好臭换行！', '#b2f2bb', 15);
        } else {
          z.eating = true;
          z.phase += dt * 7.5;
          blockingPlant.hp -= z.cfg.damage * speedMult * dt;
          if (Math.random() < 0.08) {
            spawnParticles(blockingPlant.x + 12, blockingPlant.y, '#94d82d', 2, 55);
          }
        }
      } else {
        z.eating = false;
        z.phase += dt * (4.2 * speedMult);
        z.x -= z.speed * speedMult * dt;
      }

      // Check lawn mower / lose condition strictly at left edge of lawn
      const mower = battle.mowers[z.row];
      if (z.x < GRID_X - 8) {
        if (mower.active && !mower.running) {
          mower.running = true;
          window.SoundFX.playExplosion();
          triggerShake(0.3, 8);
          showToast('🚜 守护小推车出动救场！这一行已没有小推车了！', 2200);
        } else if (!mower.active || (mower.running && mower.x > z.x + 48)) {
          endBattle(false);
          return;
        }
      }
    }

    // Update lawn mowers
    battle.mowers.forEach((m) => {
      if (!m.running) return;
      m.x += 560 * dt;
      spawnParticles(m.x - 18, GRID_Y + m.row * CELL_H + CELL_H * 0.7, '#e9ecef', 2, 65);
      battle.zombies.forEach((z) => {
        if (z.row === m.row && Math.abs(z.x - m.x) < 48) {
          damageZombie(z, 9999, true);
        }
      });
      if (m.x > CANVAS_W + 60) {
        m.running = false;
        m.active = false;
      }
    });

    // Update suns
    for (let i = battle.suns.length - 1; i >= 0; i--) {
      const s = battle.suns[i];
      s.rot += dt * 1.4;
      if (s.collecting) {
        s.collectT += dt * 2.8;
        const t = Math.min(1, s.collectT);
        s.x = s.sx + (70 - s.sx) * t;
        s.y = s.sy + (16 - s.sy) * t;
        if (t >= 1) {
          battle.sun += s.value;
          updateHUD();
          battle.suns.splice(i, 1);
        }
      } else {
        if (s.y < s.targetY) {
          s.y = Math.min(s.targetY, s.y + 115 * dt);
        } else {
          s.autoDelay -= dt;
          if (s.autoDelay <= 0) {
            s.collecting = true;
            s.sx = s.x;
            s.sy = s.y;
            window.SoundFX.playSun();
          }
        }
        s.life -= dt;
        if (s.life <= 0) battle.suns.splice(i, 1);
      }
    }

    // Update magic beams & ultimate meteors
    for (let i = battle.beams.length - 1; i >= 0; i--) {
      battle.beams[i].life -= dt;
      if (battle.beams[i].life <= 0) battle.beams.splice(i, 1);
    }

    for (let i = battle.meteors.length - 1; i >= 0; i--) {
      const m = battle.meteors[i];
      const dx = m.tx - m.x;
      const dy = m.ty - m.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 28) {
        spawnParticles(m.tx, m.ty, m.color, 14, 170);
        battle.meteors.splice(i, 1);
      } else {
        m.x += (dx / dist) * m.speed * dt;
        m.y += (dy / dist) * m.speed * dt;
        if (Math.random() < 0.65) spawnParticles(m.x, m.y, m.color, 1, 35);
      }
    }

    // Update particles & floats
    for (let i = battle.particles.length - 1; i >= 0; i--) {
      const pt = battle.particles[i];
      pt.life -= dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += pt.gravity * dt;
      if (pt.life <= 0) battle.particles.splice(i, 1);
    }

    for (let i = battle.floats.length - 1; i >= 0; i--) {
      const f = battle.floats[i];
      f.life -= dt;
      f.y -= 36 * dt;
      if (f.life <= 0) battle.floats.splice(i, 1);
    }

    // Strict win check (normal modes only; Endless runs until defense is breached or player exits!)
    const aliveEnemies = battle.zombies.filter((z) => !z.hypnotized && z.hp > 0).length;
    if (!battle.isEndless && !battle.finished && battle.spawnedCount >= battle.totalZombiesTarget && aliveEnemies === 0 && battle.killedCount >= battle.totalZombiesTarget) {
      endBattle(true);
    }
  }

  function endBattle(won) {
    battle.finished = true;
    const stats = getQuizStats();
    const acc = stats.accuracy;
    const intactMowers = battle.mowers.filter((m) => m.active && !m.running).length;

    const cur = SAVE.units[battle.unit.id] || { unlocked: true, stars: 0, bestAccuracy: 0 };
    let earnedStars = cur.stars || 0;
    let unlockedNextUnit = false;
    let endlessRewardCoins = 0;

    if (battle.isEndless) {
      // Endless settlement: award +1⭐ per 20 kills (min +1⭐ if >= 10 kills) & save high score!
      endlessRewardCoins = battle.killedCount >= 10 ? Math.max(1, Math.floor(battle.killedCount / 20)) : 0;
      cur.bestEndlessKills = Math.max(cur.bestEndlessKills || 0, battle.killedCount);
      SAVE.units[battle.unit.id] = cur;
      SAVE.starCoins = (SAVE.starCoins || 0) + endlessRewardCoins;
      persistSave();
      const bsc = $('battle-star-coins');
      if (bsc) bsc.textContent = SAVE.starCoins || 0;
      window.SoundFX.playWin();
      $('unlock-banner').style.display = 'none';
    } else if (won) {
      // Strictly 1 difficulty = 1 star (1★ choice -> 2★ fill -> 3★ spell -> unlock next unit!)
      // ALSO award spendable Star Coins every win (+1⭐ for 1★, +2⭐ for 2★, +3⭐ for 3★)!
      const stageStar = battle.starStage; // 1, 2, or 3
      const prevStars = cur.stars || 0;
      earnedStars = Math.max(prevStars, stageStar);
      cur.unlocked = true;
      cur.stars = earnedStars;
      cur.bestAccuracy = Math.max(cur.bestAccuracy, acc);
      SAVE.units[battle.unit.id] = cur;
      SAVE.starCoins = (SAVE.starCoins || 0) + stageStar;

      // Only unlock next unit once all 3 stars (all 3 difficulties) are cleared!
      if (earnedStars >= 3 && battle.unit.id < 10) {
        if (!SAVE.units[battle.unit.id + 1].unlocked) unlockedNextUnit = true;
        SAVE.units[battle.unit.id + 1].unlocked = true;
      }
      // Auto-advance default map difficulty to next unlocked star tier (user can still manually change it on map)
      if (battle.starStage === 1 && earnedStars >= 1) DIFFICULTY = 'fill';
      else if (battle.starStage === 2 && earnedStars >= 2) DIFFICULTY = 'spell';
      else if (battle.starStage === 3) DIFFICULTY = 'choice';
      syncDifficultyUI();
      persistSave();
      const bsc = $('battle-star-coins');
      if (bsc) bsc.textContent = SAVE.starCoins || 0;
      window.SoundFX.playWin();

      // Show newly unlocked plant when 3-starring unlocks next unit
      const nextPlant = CONFIG.plants.find((p) => p.unlockUnit === battle.unit.id + 1);
      const ub = $('unlock-banner');
      if (unlockedNextUnit && nextPlant) {
        ub.style.display = 'flex';
        $('unlock-img').src = SPRITES['plant_' + nextPlant.id]?.dataUrl || nextPlant.img;
        $('unlock-text').textContent = `🎉 三星解锁下一关 & 新植物：${nextPlant.name}！`;
      } else {
        ub.style.display = 'none';
      }
    } else {
      window.SoundFX.playLose();
      $('unlock-banner').style.display = 'none';
    }

    const stageTitles = { 1: '1星（中英翻译）', 2: '2星（拼读填空）', 3: '3星（完全拼写）' };
    $('result-title').textContent = battle.isEndless
      ? `♾️ 无限模式结束！击杀 ${battle.killedCount} 只${endlessRewardCoins > 0 ? ` · 奖励 +${endlessRewardCoins}⭐` : ''}`
      : won
      ? battle.starStage === 3
        ? `👑 三星大满贯！奖励 +${battle.starStage}⭐`
        : `🎉 通过 ${stageTitles[battle.starStage]}！奖励 +${battle.starStage}⭐`
      : '😵 防线被突破啦';
    $('result-subtitle').textContent = `${battle.unit.unitCode} · ${battle.unit.title}（${battle.unit.cnTitle}）`;
    $('m-count').textContent = `${stats.correct} / ${stats.total}`;
    $('m-acc').textContent = stats.total > 0 ? `${stats.accuracy}%` : '0%';
    $('m-err').textContent = stats.total > 0 ? `${stats.errorRate}%` : '0%';
    $('m-mower').textContent = `${intactMowers} / ${ROWS}`;

    // Configure Next button: 1★ -> 2★, 2★ -> 3★, 3★ -> Next Unit!
    const nextBtn = $('btn-res-next');
    if (won && battle.starStage === 1) {
      nextBtn.style.display = 'inline-block';
      nextBtn.textContent = '➡️ 挑战 2星（拼读填空）';
      nextBtn.dataset.action = 'stage2';
    } else if (won && battle.starStage === 2) {
      nextBtn.style.display = 'inline-block';
      nextBtn.textContent = '➡️ 挑战 3星（完全拼写）';
      nextBtn.dataset.action = 'stage3';
    } else if (won && battle.starStage === 3 && battle.unit.id < 10) {
      nextBtn.style.display = 'inline-block';
      nextBtn.textContent = '🎉 进入下一单元';
      nextBtn.dataset.action = 'nextUnit';
    } else {
      nextBtn.style.display = 'none';
      nextBtn.dataset.action = '';
    }

    // Render wrong-word review chips (clickable to hear pronunciation)
    const reviewBox = $('wrong-review-box');
    const wrongList = Object.values(battle.wrongWordsMap);
    if (wrongList.length === 0) {
      reviewBox.innerHTML = stats.total > 0
        ? '🏆 <b>本局零错词！</b>所有答过的单词全部一次掌握，太棒了！'
        : '💡 本局还没有答题，下次记得答英语拿星星哦！';
    } else {
      reviewBox.innerHTML = `<b>📝 本局错词复习（点单词听发音，共 ${wrongList.length} 个）：</b><div class="wrong-review-chips"></div>`;
      const chips = reviewBox.querySelector('.wrong-review-chips');
      wrongList.forEach((w) => {
        const btn = document.createElement('button');
        btn.className = 'wrong-chip';
        btn.textContent = `🔊 ${w.en} · ${w.cn}`;
        btn.addEventListener('click', () => window.SoundFX.speak(w.en));
        chips.appendChild(btn);
      });
    }

    // Reset & animate stars popping in (shows total stars earned for this unit)
    [1, 2, 3].forEach((n) => {
      const el = $('r-star-' + n);
      el.classList.remove('lit');
      if (won && earnedStars >= n) {
        setTimeout(() => {
          el.classList.add('lit');
          window.SoundFX.playStar(n - 1);
        }, n * 340);
      }
    });

    $('result-modal').classList.add('open');

    // Auto-close result & return to map after 5s so user never has to click OK (cancelled if user clicks any button)
    clearTimeout(battle._autoReturnTimer);
    battle._autoReturnTimer = setTimeout(() => {
      if ($('result-modal').classList.contains('open')) {
        $('result-modal').classList.remove('open');
        stopBattle();
        renderMap();
        showScreen('map-screen');
      }
    }, 5000);
  }

  // ===================== RENDERER =====================
  function render() {
    ctx.save();
    if (battle.shakeTime > 0) {
      const dx = (Math.random() - 0.5) * battle.shakePower * 2;
      const dy = (Math.random() - 0.5) * battle.shakePower * 2;
      ctx.translate(dx, dy);
    }

    // 1. Per-unit custom AI background lawn
    const bgImg = UNIT_BGS[battle.unit.id] || LAWN_BG;
    if (bgImg) {
      ctx.drawImage(bgImg, 0, 0, CANVAS_W, CANVAS_H);
    } else {
      ctx.fillStyle = '#5eb848';
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    }

    // Subtle unit theme tint
    if (battle.unit.lawnTint) {
      ctx.fillStyle = battle.unit.lawnTint;
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    }

    // 2. Crisp unified 5x9 playable grass lawn (eliminates double-grid mismatch with AI perspective turf)
    const lawnW = COLS * CELL_W;
    const lawnH = ROWS * CELL_H;
    const isNight = battle.unit.id === 10;

    // Outer subtle stone/turf border frame blending cleanly into the AI scenery
    ctx.save();
    ctx.fillStyle = isNight ? 'rgba(30, 44, 72, 0.85)' : 'rgba(92, 126, 62, 0.85)';
    roundRect(ctx, GRID_X - 6, GRID_Y - 6, lawnW + 12, lawnH + 12, 10);
    ctx.fill();
    ctx.strokeStyle = isNight ? 'rgba(130, 170, 255, 0.45)' : 'rgba(235, 245, 200, 0.55)';
    ctx.lineWidth = 2;
    ctx.stroke();

    const selectingPlant = Boolean(battle.selectedPlantId);
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const x = GRID_X + c * CELL_W;
        const y = GRID_Y + r * CELL_H;
        const occupied = battle.plants.some((p) => p.row === r && p.col === c);
        const even = (r + c) % 2 === 0;
        if (isNight) {
          ctx.fillStyle = even ? '#3d8b6e' : '#31765d';
        } else {
          ctx.fillStyle = even ? '#7bc84c' : '#65b33d';
        }
        ctx.fillRect(x, y, CELL_W, CELL_H);

        // Subtle grass blade accent for hand-painted texture feel
        ctx.fillStyle = even ? 'rgba(255,255,255,0.09)' : 'rgba(0,40,0,0.08)';
        ctx.fillRect(x + 12, y + CELL_H - 14, 14, 3);
        ctx.fillRect(x + CELL_W - 28, y + 12, 12, 3);

        ctx.strokeStyle = selectingPlant && !occupied ? 'rgba(255, 243, 140, 0.65)' : 'rgba(255, 255, 255, 0.12)';
        ctx.lineWidth = selectingPlant && !occupied ? 1.5 : 1;
        ctx.strokeRect(x + 0.5, y + 0.5, CELL_W - 1, CELL_H - 1);
      }
    }
    ctx.restore();

    if (battle.mouseGrid && (battle.selectedPlantId || battle.shovelMode)) {
      const { r, c } = battle.mouseGrid;
      const x = GRID_X + c * CELL_W;
      const y = GRID_Y + r * CELL_H;
      const occupied = battle.plants.some((p) => p.row === r && p.col === c);
      const canPlace = battle.shovelMode ? occupied : !occupied;
      ctx.fillStyle = canPlace
        ? battle.shovelMode ? 'rgba(255, 90, 90, 0.35)' : 'rgba(255, 235, 100, 0.36)'
        : 'rgba(255, 70, 70, 0.30)';
      ctx.fillRect(x + 2, y + 2, CELL_W - 4, CELL_H - 4);
      ctx.strokeStyle = canPlace ? (battle.shovelMode ? '#ff6b6b' : '#ffe066') : '#ff4d4f';
      ctx.lineWidth = 3;
      ctx.strokeRect(x + 2, y + 2, CELL_W - 4, CELL_H - 4);

      // Ghost preview of the selected plant centered inside this cell
      if (battle.selectedPlantId && !occupied) {
        const sp = SPRITES['plant_' + battle.selectedPlantId];
        if (sp) {
          ctx.save();
          ctx.globalAlpha = 0.65;
          const drawH = 40;
          const drawW = (sp.w / sp.h) * drawH;
          ctx.drawImage(sp.canvas, x + CELL_W / 2 - drawW / 2, y + CELL_H - drawH - 2, drawW, drawH);
          ctx.restore();
        }
      }
    }

    // 3. Lawn mowers (8 lanes)
    battle.mowers.forEach((m) => {
      if (!m.active) return;
      const y = GRID_Y + m.row * CELL_H + CELL_H / 2;
      ctx.save();
      ctx.translate(m.x, y + (m.running ? Math.sin(battle.time * 40) * 2 : 0));
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.ellipse(0, 14, 16, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffe066';
      ctx.strokeStyle = '#d9480f';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 1, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.font = '18px serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('🚜', 0, 2);
      ctx.restore();
    });

    // 4. Plants (feet planted squarely inside each 8x20 grass cell + cheer hop + visual Lv.2/Lv.3 evolution!)
    battle.plants.forEach((p) => {
      const sp = SPRITES['plant_' + p.type];
      const lvl = p.level || 1;
      const lvlScale = lvl === 3 ? 1.34 : lvl === 2 ? 1.18 : 1.0;
      const hopY = Math.sin((p.hop || 0) * Math.PI) * -10;
      ctx.save();
      ctx.translate(p.x, p.y + 9 + hopY);

      // Ground shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
      ctx.beginPath();
      ctx.ellipse(0, 4, 16 * lvlScale, 5 * lvlScale, 0, 0, Math.PI * 2);
      ctx.fill();

      // Evolution ground rotating aura ring (Lv.2 golden ring, Lv.3 double fiery ring!)
      if (lvl >= 2) {
        ctx.save();
        ctx.strokeStyle = lvl === 3 ? '#ff922b' : '#ffd43b';
        ctx.lineWidth = lvl === 3 ? 3 : 2.2;
        ctx.setLineDash(lvl === 3 ? [6, 4] : [5, 5]);
        ctx.lineDashOffset = -battle.time * (lvl === 3 ? 36 : 22);
        ctx.beginPath();
        ctx.ellipse(0, 3, 21 * lvlScale, 8 * lvlScale, 0, 0, Math.PI * 2);
        ctx.stroke();
        if (lvl === 3) {
          ctx.strokeStyle = '#ffe066';
          ctx.lineWidth = 2;
          ctx.setLineDash([]);
          ctx.beginPath();
          ctx.ellipse(0, 3, 16 * lvlScale, 6 * lvlScale, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Fever or charge aura
      if (battle.feverTimer > 0 || p.chargeGlow > 0 || lvl === 3) {
        const gRad = (lvl === 3 ? 34 : 30) + Math.sin(battle.time * 10) * 4;
        const grad = ctx.createRadialGradient(0, -16, 4, 0, -16, gRad);
        grad.addColorStop(0, lvl === 3 ? 'rgba(255, 146, 43, 0.65)' : 'rgba(255, 230, 80, 0.68)');
        grad.addColorStop(1, 'rgba(255, 200, 0, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, -16, gRad, 0, Math.PI * 2);
        ctx.fill();
      }

      const breathe = Math.sin(p.phase) * 0.045;
      const sway = Math.sin(p.phase * 0.85) * 0.06;
      const recoilX = p.recoil * 0.16;
      const recoilY = -p.recoil * 0.14;
      const bombPulse = p.cfg.role === 'bomb' || p.cfg.role === 'rowbomb' ? 1 + (0.6 - p.fuseTimer) * 0.65 : 1;
      const pop = 1 + Math.sin(p.spawnPop * Math.PI) * 0.25;

      ctx.rotate(sway);
      ctx.scale((1 + breathe + recoilX) * bombPulse * pop * lvlScale, (1 - breathe + recoilY) * bombPulse * pop * lvlScale);

      if (sp) {
        const drawH = 42;
        const drawW = (sp.w / sp.h) * drawH;
        if (lvl === 3) {
          ctx.shadowColor = '#ff922b';
          ctx.shadowBlur = 12;
        } else if (lvl === 2) {
          ctx.shadowColor = '#ffd43b';
          ctx.shadowBlur = 8;
        }
        ctx.drawImage(sp.canvas, -drawW / 2, -drawH + 3, drawW, drawH);
        ctx.shadowBlur = 0;
      } else {
        ctx.fillStyle = '#51cf66';
        ctx.beginPath();
        ctx.arc(0, -24, 26, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // Lv.3 orbiting fiery golden sparks
      if (lvl === 3) {
        for (let k = 0; k < 3; k++) {
          const ang = battle.time * 4.2 + (k * Math.PI * 2) / 3;
          const ox = p.x + Math.cos(ang) * 24;
          const oy = p.y - 10 + hopY + Math.sin(ang) * 12;
          ctx.save();
          ctx.fillStyle = k % 2 === 0 ? '#ffd43b' : '#ff6b6b';
          ctx.shadowColor = '#ff922b';
          ctx.shadowBlur = 8;
          ctx.beginPath();
          ctx.arc(ox, oy, 3.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      // Evolution Crown / Star pill badge above evolved plants
      if (lvl >= 2) {
        ctx.save();
        const badgeText = lvl === 3 ? '👑 MAX' : '⭐ Lv.2';
        ctx.font = '900 10px "PingFang SC", sans-serif';
        const bw = ctx.measureText(badgeText).width + 10;
        const by = p.y - (lvl === 3 ? 44 : 38) + hopY;
        ctx.fillStyle = lvl === 3 ? 'rgba(232, 89, 12, 0.94)' : 'rgba(240, 140, 0, 0.92)';
        ctx.strokeStyle = '#fff9db';
        ctx.lineWidth = 1.5;
        roundRect(ctx, p.x - bw / 2, by - 8, bw, 15, 7);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(badgeText, p.x, by);
        ctx.restore();
      }

      // Plant HP bar when damaged
      if (p.hp < p.maxHp) {
        const bw = 54;
        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        ctx.fillRect(p.x - bw / 2, p.y + 34, bw, 6);
        ctx.fillStyle = p.hp / p.maxHp > 0.4 ? '#69db7c' : '#ff6b6b';
        ctx.fillRect(p.x - bw / 2, p.y + 34, bw * Math.max(0, p.hp / p.maxHp), 6);
      }
    });

    // 5. Bullets
    battle.bullets.forEach((b) => {
      ctx.save();
      ctx.translate(b.x, b.y);
      if (b.isSplash) {
        ctx.fillStyle = '#2b8a3e';
        ctx.beginPath();
        ctx.arc(0, 0, 15, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#a9e34b';
        ctx.lineWidth = 3;
        ctx.stroke();
      } else if (b.isStar) {
        ctx.rotate(b.rot || 0);
        ctx.fillStyle = b.isFlame ? '#ff922b' : '#ffd43b';
        ctx.shadowColor = '#ffa94d';
        ctx.shadowBlur = 12;
        ctx.font = '20px serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('⭐', 0, 1);
      } else if (b.isPierce) {
        ctx.fillStyle = '#20c997';
        ctx.shadowColor = '#63e6be';
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.moveTo(14, 0);
        ctx.lineTo(-10, -4.5);
        ctx.lineTo(-6, 0);
        ctx.lineTo(-10, 4.5);
        ctx.closePath();
        ctx.fill();
      } else if (b.isFlame) {
        ctx.fillStyle = '#ff5722';
        ctx.shadowColor = '#ffd43b';
        ctx.shadowBlur = 14;
        ctx.beginPath();
        ctx.arc(0, 0, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffe066';
        ctx.beginPath();
        ctx.arc(2, 0, 6, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = b.isIce ? '#74c0fc' : b.isSuper ? '#ffd43b' : '#74e354';
        ctx.shadowColor = b.isIce ? '#339af0' : b.isSuper ? '#ff922b' : '#2f9e44';
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(0, 0, b.isSuper ? 12 : 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.75)';
        ctx.beginPath();
        ctx.arc(-3, -3, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    });

    // 6. Zombies (sorted by row for clean depth)
    const sortedZ = [...battle.zombies].sort((a, b) => a.row - b.row);
    sortedZ.forEach((z) => {
      const sp = SPRITES['zombie_' + z.type];
      const isLocked = z.id === battle.lockedZombieId;
      const bobY = Math.abs(Math.sin(z.phase)) * -6;
      const tilt = z.eating ? -0.14 + Math.sin(z.phase * 1.4) * 0.1 : Math.sin(z.phase) * 0.06;
      const shakeX = z.hitShake > 0 ? (Math.random() - 0.5) * 8 : 0;

      ctx.save();
      ctx.translate(z.x + shakeX, z.y + 9);

      // Lucky treasure zombie golden halo
      if (z.isLucky) {
        const lRad = 26 + Math.sin(battle.time * 8) * 3;
        const grad = ctx.createRadialGradient(0, -20, 4, 0, -20, lRad);
        grad.addColorStop(0, 'rgba(255, 224, 102, 0.78)');
        grad.addColorStop(1, 'rgba(255, 160, 0, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, -20, lRad, 0, Math.PI * 2);
        ctx.fill();
      }

      // Target lock ring on ground
      if (isLocked) {
        ctx.strokeStyle = '#ffd43b';
        ctx.lineWidth = 3;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.ellipse(0, 4, 24, 8, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Shadow (aligned squarely inside the 44px-tall grass cell, level with plants!)
      ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
      ctx.beginPath();
      ctx.ellipse(0, 4, z.cfg.isBoss ? 28 : 18, 6, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.translate(0, bobY);
      ctx.rotate(tilt);

      const drawH = z.cfg.isBoss ? 66 : 48;
      if (sp) {
        const drawW = (sp.w / sp.h) * drawH;
        if (z.hypnotized) {
          ctx.scale(-1, 1); // Face RIGHT to attack enemy zombies!
          ctx.filter = 'hue-rotate(270deg) saturate(1.7) brightness(1.12)';
        } else if (z.slowTimer > 0) {
          ctx.filter = 'hue-rotate(170deg) saturate(1.4) brightness(1.08)';
        }
        ctx.drawImage(sp.canvas, -drawW / 2, -drawH + 4, drawW, drawH);
        ctx.filter = 'none';

        if (z.hitFlash > 0) {
          ctx.globalAlpha = 0.65;
          ctx.drawImage(sp.flashCanvas, -drawW / 2, -drawH + 4, drawW, drawH);
          ctx.globalAlpha = 1;
        }
      } else {
        ctx.fillStyle = '#845ef7';
        ctx.fillRect(-16, -44, 32, 44);
      }
      // Boss 3-Layer Magic Shield Bubble
      if (z.bossShield > 0) {
        ctx.save();
        ctx.strokeStyle = 'rgba(77, 171, 247, 0.92)';
        ctx.fillStyle = 'rgba(77, 171, 247, 0.22)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, -28, 36 + Math.sin(battle.time * 6) * 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      ctx.restore();

      // Overhead word badge & HP bar
      const tagY = z.y - (z.cfg.isBoss ? 58 : 40);
      const shieldTag = z.bossShield > 0 ? `🛡️${z.bossShield} ` : '';
      const label = `${shieldTag}${z.isLucky ? '🎁 ' : ''}${z.word.icon} ${z.word.cn}`;
      ctx.save();
      ctx.font = 'bold 13px "PingFang SC", sans-serif';
      const tw = Math.max(66, ctx.measureText(label).width + 18);
      ctx.fillStyle = isLocked ? 'rgba(255, 212, 59, 0.96)' : 'rgba(24, 34, 48, 0.85)';
      ctx.strokeStyle = isLocked ? '#fff' : 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 2;
      roundRect(ctx, z.x - tw / 2, tagY - 14, tw, 24, 10);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = isLocked ? '#462104' : '#fff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, z.x, tagY - 2);

      // HP bar right below badge
      const bw = z.cfg.isBoss ? 84 : 56;
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(z.x - bw / 2, tagY + 12, bw, 6);
      ctx.fillStyle = z.cfg.isBoss ? '#ff006e' : '#ff6b6b';
      ctx.fillRect(z.x - bw / 2, tagY + 12, bw * Math.max(0, z.hp / z.maxHp), 6);
      ctx.restore();
    });

    // 7. Golden energy orbs, magic spell beams & ultimate meteors
    battle.beams.forEach((bm) => {
      const alpha = Math.max(0, bm.life / bm.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = '#ffd43b';
      ctx.shadowColor = '#ff922b';
      ctx.shadowBlur = 18;
      ctx.lineWidth = 10 * alpha + 3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(bm.sx, bm.sy);
      ctx.lineTo(bm.tx, bm.ty);
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 4 * alpha + 1;
      ctx.stroke();
      ctx.restore();
    });

    battle.meteors.forEach((m) => {
      ctx.save();
      ctx.fillStyle = m.color;
      ctx.shadowColor = m.color;
      ctx.shadowBlur = 18;
      ctx.beginPath();
      ctx.arc(m.x, m.y, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(m.x, m.y, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });

    battle.orbs.forEach((o) => {
      const t = Math.min(1, o.t);
      const cx = (o.sx + o.tx) / 2;
      const cy = Math.min(o.sy, o.ty) - 110;
      const x = (1 - t) * (1 - t) * o.sx + 2 * (1 - t) * t * cx + t * t * o.tx;
      const y = (1 - t) * (1 - t) * o.sy + 2 * (1 - t) * t * cy + t * t * o.ty;
      ctx.save();
      ctx.fillStyle = '#ffe066';
      ctx.shadowColor = '#ff922b';
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.arc(x, y, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });

    // 8. Suns
    battle.suns.forEach((s) => {
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.rot);
      const grad = ctx.createRadialGradient(0, 0, 5, 0, 0, 28);
      grad.addColorStop(0, '#fff9db');
      grad.addColorStop(0.55, '#ffd43b');
      grad.addColorStop(1, 'rgba(255, 180, 0, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, 28, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = '26px serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('☀️', 0, 1);
      ctx.restore();
    });

    // 9. Particles
    battle.particles.forEach((pt) => {
      ctx.save();
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });

    // 10. Floating text
    battle.floats.forEach((f) => {
      ctx.save();
      ctx.globalAlpha = Math.max(0, f.life / f.maxLife);
      ctx.font = `900 ${f.size}px "PingFang SC", sans-serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(0,0,0,0.65)';
      ctx.strokeText(f.text, f.x, f.y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
      ctx.restore();
    });

    ctx.restore();
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // ===================== INPUT HANDLERS =====================
  function getCanvasPos(ev) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((ev.clientX - rect.left) / rect.width) * CANVAS_W,
      y: ((ev.clientY - rect.top) / rect.height) * CANVAS_H,
    };
  }

  canvas.addEventListener('mousemove', (ev) => {
    if (!battle.active) return;
    const { x, y } = getCanvasPos(ev);

    // Auto-collect suns on hover for kid-friendly smooth gameplay
    battle.suns.forEach((s) => {
      if (!s.collecting && Math.hypot(s.x - x, s.y - y) < 38) {
        s.collecting = true;
        s.sx = s.x;
        s.sy = s.y;
        window.SoundFX.playSun();
      }
    });

    const c = Math.floor((x - GRID_X) / CELL_W);
    const r = Math.floor((y - GRID_Y) / CELL_H);
    battle.mouseGrid = r >= 0 && r < ROWS && c >= 0 && c < COLS ? { r, c } : null;
  });

  canvas.addEventListener('click', (ev) => {
    if (!battle.active || battle.finished) return;
    const { x, y } = getCanvasPos(ev);

    // 1. Collect sun
    for (const s of battle.suns) {
      if (!s.collecting && Math.hypot(s.x - x, s.y - y) < 42) {
        s.collecting = true;
        s.sx = s.x;
        s.sy = s.y;
        window.SoundFX.playSun();
        return;
      }
    }

    // 2. Manual placement of Free 3-Combo Item (with bottom-right charge count!)
    if (battle.selectedAceItemId && (battle.aceCounts[battle.selectedAceItemId] || 0) > 0) {
      const itemId = battle.selectedAceItemId;
      const shopItem = SHOP_ITEMS.find((it) => it.id === itemId) || { id: itemId, name: '豌豆射手', kind: 'plant' };
      const c = Math.floor((x - GRID_X) / CELL_W);
      const r = Math.floor((y - GRID_Y) / CELL_H);
      if (r >= 0 && r < ROWS && c >= 0 && c < COLS) {
        if (shopItem.kind === 'wand') {
          const targetP = battle.plants.find(
            (p) => p.row === r && p.col === c && ['shooter', 'ice', 'splash', 'threepeater', 'pierce', 'starfruit'].includes(p.cfg.role)
          );
          if (targetP && (targetP.level || 1) < 3) {
            targetP.level = 3;
            targetP.chargeGlow = 2.0;
            targetP.spawnPop = 1;
            window.SoundFX.playTreasure();
            spawnParticles(targetP.x, targetP.y - 10, '#ffd43b', 28, 190);
            spawnFloat(targetP.x, targetP.y - 38, '👑 魔棒直升 MAX!', '#ffe066', 18);
            battle.aceCounts[itemId]--;
            if (battle.aceCounts[itemId] <= 0) {
              battle.selectedAceItemId = null;
              battle.selectedPlantId = null;
            }
            renderPlantCards();
            return;
          } else {
            showToast('请点击草坪上一株还没满级的攻击植物！', 1600);
            return;
          }
        } else if (placePlant(shopItem.id, r, c, true)) {
          window.SoundFX.playPlant();
          const px = GRID_X + c * CELL_W + CELL_W / 2;
          const py = GRID_Y + r * CELL_H + CELL_H / 2;
          spawnParticles(px, py, '#ffd43b', 22, 160);
          spawnFloat(px, py - 32, `🎁 亲手投放：${shopItem.name}!`, '#ffe066', 16);
          battle.aceCounts[itemId]--;
          if (battle.aceCounts[itemId] <= 0) {
            battle.selectedAceItemId = null;
            battle.selectedPlantId = null;
          }
          renderPlantCards();
          return;
        } else {
          showToast('这格已经有植物啦，点旁边的空草格吧！', 1400);
          return;
        }
      }
    }

    // 3. Click zombie to lock target word
    const clickedZ = battle.zombies.find((z) => Math.hypot(z.x - x, z.y - y) < 42);
    if (clickedZ) {
      battle.lockedZombieId = clickedZ.id;
      nextQuizQuestion(clickedZ.word);
    }
  });

  // Keyboard shortcuts: 1-8 plants, A-Z direct spelling, Backspace undo, Space speak, Enter star rain
  window.addEventListener('keydown', (ev) => {
    if (!battle.active || battle.finished) return;
    if (ev.key >= '1' && ev.key <= '9') {
      const idx = parseInt(ev.key, 10) - 1;
      const cards = document.querySelectorAll('.plant-card');
      if (cards[idx]) cards[idx].click();
      return;
    }
    if (ev.key === 'Enter' && battle.ultCharge >= 10) {
      triggerUltimateStarRain();
      return;
    }
    if (ev.key === ' ' && battle.currentQuiz) {
      ev.preventDefault();
      window.SoundFX.speak(battle.currentQuiz.word.en);
      return;
    }
    if (!battle.currentQuiz || battle.currentQuiz.mode !== 'spell' || battle.quizLocked) return;
    if (ev.key === 'Backspace') {
      battle.spellTyped.pop();
      renderQuizUI();
      return;
    }
    if (/^[a-zA-Z]$/.test(ev.key)) {
      const ch = ev.key.toLowerCase();
      const q = battle.currentQuiz;
      const bIdx = q.bank.findIndex((c, i) => c === ch && !battle.spellTyped.some((t) => t.bIdx === i));
      if (bIdx !== -1) {
        const btns = document.querySelectorAll('#quiz-buttons .letter-btn');
        if (btns[bIdx] && !btns[bIdx].disabled) btns[bIdx].click();
      }
    }
  });

  // ===================== BIND BUTTONS & BOOT =====================
  function bindUI() {
    $('btn-shop').addEventListener('click', openShop);
    $('btn-close-shop').addEventListener('click', () => $('shop-modal').classList.remove('open'));
    $('btn-close-stage-select').addEventListener('click', () => $('stage-select-modal').classList.remove('open'));
    $('btn-close-almanac').addEventListener('click', () => $('almanac-modal').classList.remove('open'));
    $('btn-flashcards').addEventListener('click', () => openFlashcards(1));
    $('btn-close-flashcards').addEventListener('click', () => $('flashcards-modal').classList.remove('open'));
    $('btn-howto').addEventListener('click', () => $('howto-modal').classList.add('open'));
    $('btn-close-howto').addEventListener('click', () => $('howto-modal').classList.remove('open'));
    $('btn-tip-cancel').addEventListener('click', () => $('tip-modal').classList.remove('open'));
    $('btn-tip-ok').addEventListener('click', () => {
      $('tip-modal').classList.remove('open');
      if (_tipConfirmFn) _tipConfirmFn();
    });

    document.querySelectorAll('#map-diff-group .diff-btn').forEach((btn) => {
      btn.addEventListener('click', () => setDifficulty(btn.dataset.diff));
    });

    const toggleMute = () => {
      window.SoundFX.muted = !window.SoundFX.muted;
      updateMuteButtons();
    };
    $('btn-mute-map').addEventListener('click', toggleMute);
    $('btn-mute-battle').addEventListener('click', toggleMute);

    $('btn-exit-battle').addEventListener('click', () => {
      stopBattle();
      renderMap();
      showScreen('map-screen');
    });

    $('btn-speak').addEventListener('click', () => {
      if (battle.currentQuiz) window.SoundFX.speak(battle.currentQuiz.word.en);
    });

    $('btn-slow-speed').addEventListener('click', () => {
      window.SoundFX.slowMode = !window.SoundFX.slowMode;
      $('btn-slow-speed').textContent = window.SoundFX.slowMode ? '🐢 慢速跟读' : '🐇 正常语速';
      if (battle.currentQuiz) window.SoundFX.speak(battle.currentQuiz.word.en);
    });

    $('btn-ult').addEventListener('click', triggerUltimateStarRain);

    $('btn-clear-spell').addEventListener('click', () => {
      battle.spellTyped = [];
      battle.fillTyped = [];
      renderQuizUI();
    });

    $('btn-hint').addEventListener('click', () => {
      const q = battle.currentQuiz;
      if (!q) return;
      window.SoundFX.speak(q.word.en);
      showToast(`🔊 再读一次：${q.word.cn} ${q.word.phonetic}`, 1400);
    });

    $('btn-res-map').addEventListener('click', () => {
      clearTimeout(battle._autoReturnTimer);
      $('result-modal').classList.remove('open');
      stopBattle();
      renderMap();
      showScreen('map-screen');
    });

    $('btn-res-retry').addEventListener('click', () => {
      clearTimeout(battle._autoReturnTimer);
      const curDiff = battle.isEndless ? 'endless' : battle.starStage === 1 ? 'choice' : battle.starStage === 2 ? 'fill' : 'spell';
      startUnitBattle(battle.unit.id, curDiff);
    });

    $('btn-res-next').addEventListener('click', () => {
      clearTimeout(battle._autoReturnTimer);
      const action = $('btn-res-next').dataset.action;
      if (action === 'stage2') {
        startUnitBattle(battle.unit.id, 'fill');
      } else if (action === 'stage3') {
        startUnitBattle(battle.unit.id, 'spell');
      } else if (action === 'nextUnit' && battle.unit.id < 10) {
        startUnitBattle(battle.unit.id + 1, 'choice');
      }
    });
  }

  async function init() {
    SAVE = loadSave();
    DIFFICULTY = ['choice', 'fill', 'spell'].includes(SAVE.difficulty) ? SAVE.difficulty : 'choice';
    bindUI();
    syncDifficultyUI();
    updateMuteButtons();
    const res = await fetch('../assets/config/units.json?v=20261223_3');
    CONFIG = await res.json();
    renderMap();
    await preloadArt();
    if (battle.active) renderPlantCards();
  }

  init();
})();
