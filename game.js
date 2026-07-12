// ============================================
// スクールバトラーズ - ゲーム進行 ＆ 特殊効果エンジン
// ============================================
const Game = (() => {
  let G = null;      // ゲーム状態
  let uidSeq = 1;
  let pendingRevenge = []; // 破壊時の道連れ効果キュー

  const FALLBACK_CARD = { name: "（削除されたカード）", cost: 0, stars: 1, bp: 0, dp: 0, effect: "", image: "", kind: "object" };
  const RARE_DRAW_COST = 4;
  // ドラフトプールは毎回ランダムに絞り込む（環境の固定化を防ぎ、対戦のたびに評価をやり直させる）
  const DRAFT_POOL_SIZE = 30;

  // 「今日の校則」：対戦開始時にランダムで1つ選ばれる、その試合限りの全体ルール
  const SCHOOL_RULES = [
    { id: "none", name: "特になし", desc: "今日は通常授業。特別なルールはありません。" },
    { id: "sports_day", name: "体育の日", desc: "生徒カードは全員 BP+300。" },
    { id: "blackout", name: "停電", desc: "レストして発動する効果は、1ターンに1回までしか使えません。" },
    { id: "marathon", name: "持久走", desc: "手札の上限は5枚。ターン開始のドロー後に超えた分は、コストが低い順に自動で山札の下へ戻します。" },
    { id: "founding_day", name: "創立記念日", desc: `「転校生を迎える」のコストがマナ3に下がります（通常${RARE_DRAW_COST}）。` }
  ];
  function pickSchoolRule() { return SCHOOL_RULES[Math.floor(Math.random() * SCHOOL_RULES.length)]; }
  function rareCost() { return (G.rule && G.rule.id === "founding_day") ? 3 : RARE_DRAW_COST; }

  // 「ロケーション戦」（試作・CPU専用）：校庭を3つの場所に分け、攻撃・ブロックは同じ場所内でのみ可能にする
  const LOCATIONS = [
    { id: 0, name: "校門", key: "gate" },
    { id: 1, name: "グラウンド", key: "ground" },
    { id: 2, name: "体育館裏", key: "gym-back" }
  ];
  function sameLoc(a, b) { return !G.locations || a.loc === b.loc; }

  // 破壊されたとき道連れにする効果を持つカード
  const REVENGE = new Set(["tsureshon"]);
  // 攻撃がブロックされないカード
  const UNBLOCKABLE = new Set(["takeda"]);
  // 校庭に出たターンから攻撃できるが、そのターンの終わりに自動で下校するカード（召喚酔いなし）
  const ONE_TURN_ONLY = new Set(["obata"]);
  // レストして発動する起動効果（ラベル付き）
  const ACT_LABEL = {
    printgun: "レストして山札から1枚引く",
    kochosensei: "レストして山札から1枚引く",
    miyano: "レストして相手の校舎カードを1枚破壊",
    taifu: "レストして手札の生徒を校舎へ出す",
    hakushu: "レストして相手カードのBPを700下げる",
    kurihara: "レストして相手の手札を見る",
    jijitsu: "レストしてこのターン生徒全員のBP−500",
    onda: "レストして高橋くんをイメチェンさせる",
    hinan: "レストして校庭のカード1枚を校舎へ移動",
    daisouji: "レストして物カードの数×200、相手カードのBPを下げる",
    kurasugae: "レストして生徒4人以上なら自陣の生徒全員DP+1"
  };
  const ACTIVATED = new Set(Object.keys(ACT_LABEL));

  // ---------- ユーティリティ ----------
  function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }
  function inst(cardId) { return { uid: uidSeq++, cid: cardId, rested: false }; }
  function cardOf(i) { return App.getCard(i.cid) || FALLBACK_CARD; }
  function log(msg) { G.log.unshift(msg); if (G.log.length > 60) G.log.pop(); }
  function root() { return document.getElementById("game-root"); }
  function pname(idx) { return G.players[idx].name; }
  function opp(idx) { return 1 - idx; }
  function hasInPlay(player, id) {
    return player.field.some(x => x.cid === id) || player.mana.some(x => x.cid === id);
  }
  // カードインスタンスの持ち主を探す（-1 = 見つからない）
  function ownerOf(ci) {
    for (let i = 0; i < 2; i++) {
      const p = G.players[i];
      if (p.field.includes(ci) || p.mana.includes(ci) || p.hand.includes(ci) || p.home.includes(ci)) return i;
    }
    return -1;
  }

  // ---------- 実効ステータス（バフ・デバフ込み） ----------
  function effBP(ownerIdx, ci) {
    const c = cardOf(ci);
    let bp = c.bp;
    const own = G.players[ownerIdx];
    if (c.female) bp += 500 * own.field.filter(x => x.cid === "maegami").length; // 命の前髪
    if (c.female) bp += 200 * own.field.filter(x => x.cid === "gasshoubu").length; // 放課後の合唱部
    if (ci.cid === "suzuki" && hasInPlay(own, "sharp")) bp += 500;                // 鈴木×シャーペン
    if (G.rule && G.rule.id === "sports_day" && c.kind === "student") bp += 300;  // 今日の校則：体育の日
    bp -= (ci.tempBpDown || 0);                                                    // 広がらない拍手
    return Math.max(0, bp);
  }
  function effDP(ownerIdx, ci) {
    const c = cardOf(ci);
    let dp = c.dp;
    const own = G.players[ownerIdx];
    if (c.female) dp += 1 * own.field.filter(x => x.cid === "maegami").length;
    if (ci.cid === "suzuki" && hasInPlay(own, "sharp")) dp += 1;
    dp += (ci.tempDpUp || 0); // クラス替えの発表
    return Math.max(0, dp);
  }
  // 戦闘時BP（対戦相手の種別による補正込み）
  function battleBP(sideIdx, ci, oppCi) {
    let bp = effBP(sideIdx, ci);
    if (ci.cid === "hamano" && cardOf(oppCi).kind === "teacher") bp = Math.max(0, bp - 1000);
    return bp;
  }
  // マナ値（シャーペン＋鈴木のコンボ込み）
  function manaValue(ownerIdx, m) {
    let v = cardOf(m).stars;
    if (m.cid === "sharp" && hasInPlay(G.players[ownerIdx], "suzuki")) v += 2;
    return v;
  }
  function isUnblockable(ci) { return UNBLOCKABLE.has(ci.cid); }

  // ---------- 視点・操作可否（CPU対戦／オンライン対戦用） ----------
  // CPU対戦では常に人間（プレイヤー0）視点、オンライン対戦では常に自分の座席視点で描画する
  function viewIdx() {
    if (!G) return 0;
    if (G.vsCPU) return 0;
    if (G.online) return G.myIdx;
    return G.active;
  }
  // 今、画面の人間が操作できるか（自分の手番か）
  // ゲスト側は、意図を送信してからホストの次のスナップショットが届くまでは操作不可（多重送信防止）
  function interactive() {
    if (amGuest() && _awaitingAck) return false;
    return viewIdx() === G.active;
  }
  function isCpuTurn() { return G.vsCPU && G.active === G.cpuIdx; }
  // オンライン対戦で、今は相手（ネットワークの向こう側）の手番か（ホスト視点でのみ使う）
  function isRemoteTurn() { return !!(G && G.online && G.role === "host" && G.active !== G.myIdx); }
  // Gがまだ無いタイミング（対戦開始前の受信など）でも安全に判定できるようnullガード付き
  function amHost() { return !!(G && G.online && G.role === "host"); }
  function amGuest() { return !!(G && G.online && G.role === "guest"); }

  // ---------- プール構築 ----------
  function buildPool() {
    // レアと進化専用（token）カードはドラフト・デッキに入らない
    const normals = App.getCards().filter(c => !c.rare && !c.token);
    if (normals.length < 2) { alert("通常カードが足りません。"); return null; }
    const shuffled = shuffle(normals.map(c => c.id));
    // 毎回ランダムに一部だけを採用し、対戦のたびに「今回は何が強いか」を評価し直させる
    let size = Math.min(DRAFT_POOL_SIZE, shuffled.length);
    if (size % 2 !== 0) size -= 1; // 偶数にして余りカードが出ないようにする
    return shuffled.slice(0, size);
  }
  function buildRareDeck() {
    return shuffle(App.getCards().filter(c => c.rare).map(c => inst(c.id)));
  }

  // ---------- ドラフト ----------
  // onlineOpts: オンライン対戦時にホストが渡す { online:true, myIdx:0, role:"host" }
  function startDraft(vsCPU, onlineOpts) {
    const pool = buildPool();
    if (!pool) return;
    // 奇数枚の場合、最後まで余った1枚はどちらのデッキにも入らず未使用になる
    G = { mode: "draft", vsCPU: !!vsCPU, cpuIdx: 1, pool, picks: [[], []], picker: 0, deckTarget: Math.floor(pool.length / 2) };
    if (onlineOpts) Object.assign(G, onlineOpts);
    App.showScreen("game");
    renderDraft();
    if (amHost()) broadcastDraftState();
  }
  function startDraftCPU() { startDraft(true); }

  function draftName(idx) {
    if (G.vsCPU && idx === 1) return "CPU 🤖";
    if (G.online) return idx === viewIdx() ? "あなた" : "友達";
    return "プレイヤー" + (idx + 1);
  }

  // ドラフト画面での分類：人物（生徒・先生）／設備・出来事（効果あり・なし）
  const DRAFT_CATEGORIES = ["人物", "設備・出来事（効果あり）", "設備・出来事"];
  function draftCategory(c) {
    if (c.kind === "student" || c.kind === "teacher") return "人物";
    return c.effect ? "設備・出来事（効果あり）" : "設備・出来事";
  }

  function renderDraft() {
    const r = root();
    r.innerHTML = "";
    const cpuPicking = G.vsCPU && G.picker === 1;
    const notMyTurn = G.online && G.picker !== viewIdx();
    const disablePool = cpuPicking || notMyTurn;

    const head = document.createElement("div");
    head.className = "draft-head";
    head.innerHTML = cpuPicking
      ? `デッキ構築フェーズ：<b>CPU 🤖</b> が選択中…（残り ${G.pool.length}枚）`
      : notMyTurn
        ? `デッキ構築フェーズ：<b>${draftName(G.picker)}</b> が選択中…（残り ${G.pool.length}枚）`
        : `デッキ構築フェーズ：<b>${draftName(G.picker)}</b> がカードを1枚選んでください（残り ${G.pool.length}枚）`;
    r.appendChild(head);

    // プール全体の目安：残りのDP保有カード数とコスト分布（判断材料として表示）
    const poolCards = G.pool.map(id => App.getCard(id) || FALLBACK_CARD);
    const dpCardCount = poolCards.filter(c => c.dp > 0).length;
    const costCounts = {};
    poolCards.forEach(c => { costCounts[c.cost] = (costCounts[c.cost] || 0) + 1; });
    const costLine = Object.keys(costCounts).sort((a, b) => a - b)
      .map(cost => `コスト${cost}:${costCounts[cost]}`).join("　");
    const poolStats = document.createElement("div");
    poolStats.className = "draft-pool-stats";
    poolStats.textContent = `残りプール：攻撃力(DP)持ち ${dpCardCount}枚　｜　${costLine}`;
    r.appendChild(poolStats);

    const decks = document.createElement("div");
    decks.className = "draft-decks";
    [0, 1].forEach(p => {
      const box = document.createElement("div");
      box.className = "draft-deck-box" + (G.picker === p ? " turn" : "");
      const counts = {};
      G.picks[p].forEach(id => counts[id] = (counts[id] || 0) + 1);
      let list = Object.keys(counts).map(id => {
        const c = App.getCard(id) || FALLBACK_CARD;
        return `<li>${c.name}${counts[id] > 1 ? " ×" + counts[id] : ""}</li>`;
      }).join("");
      // 判断材料として、今の手持ちのDP合計と平均コストを表示（自分の分だけ・CPU/相手の分は伏せる）
      const showStats = p === viewIdx() || !(G.vsCPU || G.online);
      let statsLine = "";
      if (showStats && G.picks[p].length) {
        const cards = G.picks[p].map(id => App.getCard(id) || FALLBACK_CARD);
        const totalDp = cards.reduce((s, c) => s + (c.dp || 0), 0);
        const avgCost = (cards.reduce((s, c) => s + c.cost, 0) / cards.length).toFixed(1);
        statsLine = `<div class="draft-stats">DP合計 ${totalDp}　平均コスト ${avgCost}</div>`;
      }
      box.innerHTML = `<h4>${draftName(p)}のデッキ（${G.picks[p].length}/${G.deckTarget}）</h4>${statsLine}<ul>${list}</ul>`;
      decks.appendChild(box);
    });
    r.appendChild(decks);

    // カテゴリ順にグループ分けして表示（選びやすくするため）
    const poolDiv = document.createElement("div");
    poolDiv.className = "draft-pool" + (disablePool ? " disabled" : "");
    const grouped = {};
    DRAFT_CATEGORIES.forEach(cat => { grouped[cat] = []; });
    G.pool.forEach((id, idx) => {
      const c = App.getCard(id) || FALLBACK_CARD;
      grouped[draftCategory(c)].push({ id, idx, c });
    });
    DRAFT_CATEGORIES.forEach(cat => {
      const list = grouped[cat];
      if (!list.length) return;
      const head = document.createElement("div");
      head.className = "draft-group-head";
      head.textContent = `${cat}（${list.length}枚）`;
      poolDiv.appendChild(head);
      const row = document.createElement("div");
      row.className = "draft-group-row";
      list.forEach(({ idx, c }) => {
        row.appendChild(App.cardEl(c, {
          onClick: disablePool ? null : () => draftPick(idx)
        }));
      });
      poolDiv.appendChild(row);
    });
    r.appendChild(poolDiv);

    const quit = document.createElement("button");
    quit.className = "btn btn-ghost";
    quit.style.margin = "10px auto";
    quit.textContent = "中断してメニューに戻る";
    quit.onclick = () => {
      if (confirm("ドラフトを中断しますか？")) { if (G.online) Net.disconnect(); App.showScreen("menu"); }
    };
    r.appendChild(quit);

    // CPUの番なら自動で選ぶ
    if (cpuPicking) setTimeout(cpuDraftPick, 850);
  }

  function draftPick(idx) {
    if (amGuest()) { sendIntent({action: "draftPick", idx }); return; }
    const pickerIdx = G.picker;
    const pickedId = G.pool[idx];
    G.picks[pickerIdx].push(pickedId);
    G.pool.splice(idx, 1);
    G.picker = opp(pickerIdx);
    // 相手（CPU・オンラインの対戦相手）が選んだカードをポップアップで少し見せる
    if ((G.vsCPU || G.online) && pickerIdx !== viewIdx()) showDraftPickToast(pickerIdx, pickedId);
    if (amHost()) broadcastDraftState(pickerIdx, pickedId);
    // 残り1枚（奇数の余り）になったら、その1枚は使わずに終了
    if (G.pool.length <= 1) finishDraft();
    else renderDraft();
  }

  // 相手が選んだカードを中央にポップアップ表示（約1.8秒）
  function showDraftPickToast(pickerIdx, cardId) {
    const card = App.getCard(cardId);
    if (!card) return;
    const wrap = document.createElement("div");
    wrap.className = "draft-pick-toast";
    const title = document.createElement("div");
    title.className = "dpt-title";
    title.textContent = `${draftName(pickerIdx)} が選んだカード`;
    wrap.appendChild(title);
    const c = App.cardEl(card);
    c.classList.add("dpt-card");
    wrap.appendChild(c);
    centerToast(wrap);
    setTimeout(hideToast, 1800);
  }

  // CPUのドラフト選択：コスト効率（BP/DP/効果をコストで割る）＋マナ値を評価
  // DPは勝利条件に直結するので重めに評価する
  function cpuDraftPick() {
    if (!G.pool.length) { finishDraft(); return; }
    const val = id => {
      const c = App.getCard(id) || FALLBACK_CARD;
      return (c.bp + c.dp * 400 + (c.effect ? 600 : 0)) / (c.cost + 1) + c.stars * 60;
    };
    let bi = 0, bv = -1;
    G.pool.forEach((id, i) => { const v = val(id); if (v > bv) { bv = v; bi = i; } });
    draftPick(bi);
  }

  function finishDraft() {
    const onlineOpts = G.online ? { online: true, myIdx: G.myIdx, role: G.role } : null;
    initMatch(G.picks[0], G.picks[1], G.vsCPU, onlineOpts);
  }

  // ---------- ランダムデッキ ----------
  function startRandom() {
    const pool = buildPool();
    if (!pool) return;
    const half = Math.floor(pool.length / 2);
    initMatch(pool.slice(0, half), pool.slice(half, half * 2));
  }

  // ---------- CPU対戦（ランダムデッキ） ----------
  function startCPU() {
    const pool = buildPool();
    if (!pool) return;
    const half = Math.floor(pool.length / 2);
    initMatch(pool.slice(0, half), pool.slice(half, half * 2), true);
  }

  // ---------- ロケーション戦（試作・CPU専用） ----------
  function startLocationCPU() {
    const pool = buildPool();
    if (!pool) return;
    const half = Math.floor(pool.length / 2);
    initMatch(pool.slice(0, half), pool.slice(half, half * 2), true, { locations: true });
  }

  // ---------- 対戦開始 ----------
  function mkPlayer(name, deckIds) {
    const deck = shuffle(deckIds.map(inst));
    return { name, life: 10, deck, hand: [], mana: [], field: [], home: [], manaBank: 0 };
  }

  // onlineOpts: { online:true, myIdx:0, role:"host" }（オンライン対戦時、常にホストが呼ぶ）
  function initMatch(d1, d2, vsCPU, onlineOpts) {
    pendingRevenge = [];
    G = {
      mode: "game",
      vsCPU: !!vsCPU,
      cpuIdx: 1,
      players: [mkPlayer("プレイヤー1", d1), mkPlayer(vsCPU ? "CPU 🤖" : (onlineOpts ? "友達" : "プレイヤー2"), d2)],
      rareDeck: buildRareDeck(),
      rule: pickSchoolRule(),
      active: 0,
      turnNo: 0,
      manaPlaced: false,
      log: [],
      winner: null
    };
    if (onlineOpts) Object.assign(G, onlineOpts);
    G.players.forEach(p => { for (let i = 0; i < 5; i++) p.hand.push(p.deck.pop()); });
    App.showScreen("game");
    log("対戦開始！ 校舎ライフはお互い10。");
    if (G.locations) log(`🗺 ロケーション戦（試作）：校庭は「${LOCATIONS.map(l => l.name).join("」「")}」の3か所。攻撃・ブロックは同じ場所内でのみ可能です。`);
    if (G.rule.id !== "none") log(`📋 今日の校則：「${G.rule.name}」——${G.rule.desc}`);
    if (G.rareDeck.length) log(`レア山札（${G.rareDeck.length}枚）を配置。マナ${rareCost()}で1枚引けます。`);
    if (G.online) { log("オンライン対戦：あなたが先攻です。"); beginTurn(0); }
    else if (vsCPU) { log("CPU対戦：あなたが先攻です。"); beginTurn(0); }
    else showPass(0, () => beginTurn(0));
  }

  // ---------- 端末を渡す ----------
  function showPass(playerIdx, cb) {
    const ov = document.getElementById("pass-overlay");
    document.getElementById("pass-message").innerHTML =
      `${pname(playerIdx)} の番です<span class="pass-sub">端末を ${pname(playerIdx)} に渡してください。<br>相手に手札が見えないように注意！</span>`;
    const btn = document.getElementById("pass-button");
    btn.textContent = "手札を見てターン開始";
    ov.classList.remove("hidden");
    btn.onclick = () => { ov.classList.add("hidden"); cb(); };
  }

  // ---------- ターン進行 ----------
  function beginTurn(playerIdx) {
    hideToast();
    // 「校庭に出たターンだけ攻撃できる」カードは、そのターンが終わったら自動で下校する
    [0, 1].forEach(i => {
      G.players[i].field.filter(c => ONE_TURN_ONLY.has(c.cid)).forEach(c => {
        log(`「${cardOf(c).name}」はそのターンだけの登場だったので、自ら下校した`);
        destroyCard(i, c, "1ターン限定");
      });
    });
    G.active = playerIdx;
    G.turnNo++;
    G.manaPlaced = false;
    G.rareDrawnThisTurn = false;
    G.actEffectUsedThisTurn = false;
    const p = G.players[playerIdx];
    p.manaBank = 0; // マナ残高はターンをまたいで持ち越さない
    p.mana.forEach(c => c.rested = false);
    p.field.forEach(c => { c.rested = false; c.sick = false; }); // 召喚酔いも解除
    // 相手ターンが始まったので、直前に召喚したカードの召喚酔い（💤表示）は解除する
    // （召喚酔い中でもブロックはできるため、相手ターンではもう酔い表示を残さない）
    G.players[opp(playerIdx)].field.forEach(c => { c.sick = false; });
    // 自分がかけた一時デバフ（広がらない拍手・大掃除の号令）を解除
    [...G.players[0].field, ...G.players[1].field, ...G.players[0].mana, ...G.players[1].mana]
      .forEach(x => { if (x._dbfBy === playerIdx) { x.tempBpDown = 0; x._dbfBy = null; } });
    // 自分がかけた一時バフ（クラス替えの発表）を解除
    [...G.players[0].field, ...G.players[1].field]
      .forEach(x => { if (x._buffBy === playerIdx) { x.tempDpUp = 0; x._buffBy = null; } });
    // ドロー
    if (p.deck.length > 0) {
      p.hand.push(p.deck.pop());
      log(`${p.name}：カードを1枚引いた（山札 残り${p.deck.length}枚）`);
    } else {
      log(`${p.name}：山札が無いためドローできない`);
    }
    // 長引く職員会議：自陣に先生カードが2人以上いるなら、ターン開始時にもう1枚引く
    if (p.field.some(x => x.cid === "kaigi") && p.field.filter(x => cardOf(x).kind === "teacher").length >= 2) {
      if (p.deck.length > 0) {
        p.hand.push(p.deck.pop());
        log(`✨「長引く職員会議」の効果：${p.name}がもう1枚引いた（山札 残り${p.deck.length}枚）`);
      }
    }
    // 今日の校則「持久走」：手札は5枚まで。超えた分はコストが低い順に山札の下へ戻す
    if (G.rule && G.rule.id === "marathon" && p.hand.length > 5) {
      const excess = p.hand.length - 5;
      const sorted = p.hand.slice().sort((a, b) => cardOf(a).cost - cardOf(b).cost);
      for (let i = 0; i < excess; i++) {
        const c = sorted[i];
        p.hand.splice(p.hand.indexOf(c), 1);
        p.deck.unshift(c); // 山札の一番下（次に引かれるのは末尾からのpop）へ戻す
      }
      log(`🏃 持久走：${p.name}の手札が上限（5枚）を超えたため、${excess}枚を山札の下へ戻した`);
    }
    // 最終下校時刻：両者の山札とレア山札がすべて尽きたら、以降は毎ターン開始時に自分の校舎へ1ダメージ
    if (G.players[0].deck.length === 0 && G.players[1].deck.length === 0 && G.rareDeck.length === 0) {
      p.life -= 1;
      log(`🌆 最終下校時刻：山札が尽きたため、${p.name}の校舎に1ダメージ（残りライフ${Math.max(0, p.life)}）`);
      checkWin();
      if (G.winner !== null) return;
    }
    renderGame();
    maybeKagi();
    if (isCpuTurn() && G.winner === null) setTimeout(runCpuTurn, 1000);
  }

  function endTurn() {
    if (amGuest()) { sendIntent({action: "endTurn" }); return; }
    const next = opp(G.active);
    if (G.vsCPU || G.online) { beginTurn(next); return; }   // CPU対戦・オンライン対戦は端末を渡さない
    showPass(next, () => beginTurn(next));
  }

  // 🔑 結局、カバンの底にある鍵：ターン開始時に相手カード1枚をレスト
  function maybeKagi() {
    const me = G.active, en = opp(me);
    const kagis = G.players[me].field.filter(x => x.cid === "kagi");
    const targets = G.players[en].field.concat(G.players[en].mana).filter(x => !x.rested);
    if (!kagis.length || !targets.length) return;
    // CPUの鍵は自動発動（相手の一番強いアクティブカードをレスト）
    if (isCpuTurn()) {
      const fieldT = G.players[en].field.filter(x => !x.rested);
      const pool = fieldT.length ? fieldT : targets;
      const t = pool.slice().sort((a, b) => effBP(en, b) - effBP(en, a))[0];
      t.rested = true;
      log(`🔑 ${pname(me)}の鍵の効果：相手の「${cardOf(t).name}」をレストした`);
      renderGame();
      centerToast(`🔑 CPUの鍵：あなたの「${cardOf(t).name}」をレスト`);
      return;
    }
    // オンライン対戦で、鍵の持ち主（アクティブプレイヤー）がゲストなら選択を委任する
    if (G.online && me === 1) {
      _pendingKagiCb = (t) => {
        if (!t) return;
        t.rested = true;
        log(`🔑 鍵の効果：相手の「${cardOf(t).name}」をレストした`);
        renderGame();
      };
      Net.send({ type: "kagiChoiceRequest", targetUids: targets.map(t => t.uid) });
      return;
    }
    chooseCard(targets, "🔑「結局、カバンの底にある鍵」の効果", (t) => {
      t.rested = true;
      log(`🔑 鍵の効果：相手の「${cardOf(t).name}」をレストした`);
      renderGame();
    }, { note: "相手のカード1枚をレスト状態にできます", cancelLabel: "使わない" });
  }

  // ---------- 勝敗 ----------
  function checkWin() {
    G.players.forEach((p, i) => { if (p.life <= 0 && G.winner === null) G.winner = opp(i); });
    if (G.winner !== null) renderVictory();
  }

  function renderVictory() {
    const r = root();
    r.innerHTML = "";
    // CPU対戦で人間が負けたときだけ「敗北」演出（2人対戦は同じ端末で見るので常に勝利演出）
    const iAmDefeated = G.vsCPU && G.winner === G.cpuIdx;
    const box = document.createElement("div");
    box.className = "victory-box " + (iAmDefeated ? "defeat" : "victory");
    box.innerHTML = iAmDefeated
      ? `<div class="vb-rays"></div>
         <div class="vb-icon">💀</div>
         <h2>敗北……</h2>
         <p>${pname(G.winner)} の勢いを止められなかった。あなたの校舎は廃校に……</p>`
      : `<div class="vb-rays"></div>
         <div class="vb-icon">🏆</div>
         <h2>${pname(G.winner)} の勝利！</h2>
         <p>${pname(opp(G.winner))} の校舎は廃校になってしまった…</p>`;
    const btn = document.createElement("button");
    btn.className = "btn btn-gold btn-big";
    btn.textContent = "メニューに戻る";
    btn.style.maxWidth = "300px";
    btn.onclick = () => App.showScreen("menu");
    box.appendChild(btn);
    r.appendChild(box);

    if (amHost()) broadcastSnapshot();
  }

  // ---------- 描画 ----------
  function renderGame() {
    if (G.winner !== null) { renderVictory(); return; }
    const r = root();
    r.innerHTML = "";
    const me = viewIdx(), en = opp(me);

    if (G.rule && G.rule.id !== "none") {
      const ruleBanner = document.createElement("div");
      ruleBanner.className = "rule-banner";
      ruleBanner.innerHTML =
        `<div class="rb-top"><span class="rb-icon">📋</span><span class="rb-label">今日の校則</span><span class="rb-name">${G.rule.name}</span></div>` +
        `<div class="rb-desc">${G.rule.desc}</div>`;
      r.appendChild(ruleBanner);
    }

    r.appendChild(playerStrip(en, true));

    // 左：校舎・校庭（つながったグラウンド）／右：共用エリア（全高）
    const row = document.createElement("div");
    row.className = "board-row";
    const main = document.createElement("div");
    main.className = "board-main";
    main.appendChild(zone(`${pname(en)} の校舎（マナ）`, G.players[en].mana, "mana-enemy"));
    const fields = document.createElement("div");
    fields.className = "fields-group";
    fields.appendChild(zone(`${pname(en)} の校庭（戦闘エリア）`, G.players[en].field, "field-enemy"));
    const divider = document.createElement("div");
    divider.className = "field-divider";
    fields.appendChild(divider);
    fields.appendChild(zone(`自分の校庭（戦闘エリア）`, G.players[me].field, "field-mine"));
    main.appendChild(fields);
    main.appendChild(zone(`自分の校舎（マナ）${manaSuffix(me)}`, G.players[me].mana, "mana-mine"));
    row.appendChild(main);
    row.appendChild(sidePanel());
    r.appendChild(row);

    r.appendChild(zone(`手札（ドラッグして校庭・校舎へ）`, G.players[me].hand, "hand"));
    r.appendChild(playerStrip(me, false));
    r.appendChild(actionBar());

    if (amHost()) broadcastSnapshot();
  }

  // 現在使えるマナの合計（アクティブなマナカードの★合計＋残高）を校舎ラベルの横に表示
  function manaSuffix(idx) {
    const p = G.players[idx];
    const active = p.mana.filter(m => !m.rested).reduce((s, m) => s + manaValue(idx, m), 0);
    const total = active + (p.manaBank || 0);
    return `　🔷現在のマナ：${total}`;
  }

  // ---------- 右端の共用エリア（レア山札＝校庭の境目に配置） ----------
  function sidePanel() {
    const side = document.createElement("div");
    side.className = "board-side";
    const center = document.createElement("div");
    center.className = "side-center";
    const pile = document.createElement("div");
    pile.className = "rare-pile-img" + (G.rareDeck.length ? "" : " empty-pile");
    center.appendChild(pile);
    const info = document.createElement("div");
    info.className = "rare-info";
    info.innerHTML = `レア山札<br>残り ${G.rareDeck.length}枚`;
    center.appendChild(info);
    side.appendChild(center);
    return side;
  }

  function logDiv() {
    const d = document.createElement("div");
    d.className = "game-log";
    d.innerHTML = G.log.slice(0, 8).map((m, i) => `<div class="${i === 0 ? "log-new" : ""}">${m}</div>`).join("");
    return d;
  }

  // ---------- 下部アクションバー ----------
  function actionBar() {
    // CPUの手番中は操作不可（思考中バナー）
    if (!interactive()) {
      const bar = document.createElement("div");
      bar.className = "action-bar cpu-thinking";
      const t = document.createElement("div");
      t.className = "cpu-think";
      t.innerHTML = `🤖 <b>${pname(G.active)}</b> が考えています…`;
      bar.appendChild(t);
      bar.appendChild(logDiv());
      return bar;
    }
    const me = G.active, en = opp(me);
    const bar = document.createElement("div");
    bar.className = "action-bar";

    const endBtn = document.createElement("button");
    endBtn.className = "abtn-img abtn-end";
    endBtn.title = "ターン終了（相手に交代）";
    endBtn.onclick = endTurn;
    bar.appendChild(endBtn);

    const rareBtn = document.createElement("button");
    rareBtn.className = "abtn-img abtn-rare";
    rareBtn.title = G.rareDrawnThisTurn ? "レア山札は1ターンに1回まで" : `マナ${rareCost()}でレア山札から1枚引く`;
    rareBtn.disabled = G.rareDeck.length === 0 || G.rareDrawnThisTurn;
    rareBtn.onclick = rareDrawFlow;
    bar.appendChild(rareBtn);

    const resignBtn = document.createElement("button");
    resignBtn.className = "abtn-img abtn-resign";
    resignBtn.title = "投了";
    resignBtn.onclick = () => {
      if (confirm(`${pname(me)} が投了しますか？`)) { G.winner = en; renderVictory(); }
    };
    bar.appendChild(resignBtn);

    bar.appendChild(logDiv());

    return bar;
  }

  // 各プレイヤーの情報バー：ボード枠（画像）に、名前の横のライフ10個・山札/手札/自宅の数値を重ねる
  function playerStrip(idx, isEnemy) {
    const p = G.players[idx];
    const div = document.createElement("div");
    div.className = "player-strip" + (G.active === idx ? " turn-active" : "") + (isEnemy ? " strip-enemy" : " strip-mine");

    const board = document.createElement("div");
    board.className = "board-bar";

    // プレイヤー名（ボード画像には焼き込まず、コードで描画＝CPU/2人/オンラインで正しく出す）
    const nameEl = document.createElement("span");
    nameEl.className = "bb-name";
    nameEl.textContent = p.name;
    board.appendChild(nameEl);

    // ライフ（プレイヤー名の横に10個小さく並べる。残りライフ分だけ点灯）＋数値表記
    const lifeRow = document.createElement("div");
    lifeRow.className = "life-row";
    for (let i = 0; i < 10; i++) {
      const pip = document.createElement("span");
      pip.className = "life-pip " + (i < p.life ? "on" : "off");
      lifeRow.appendChild(pip);
    }
    const lifeNum = document.createElement("span");
    lifeNum.className = "life-num-text";
    lifeNum.textContent = `${Math.max(0, p.life)}/10`;
    lifeRow.appendChild(lifeNum);
    board.appendChild(lifeRow);

    const mkNum = (cls, txt) => {
      const s = document.createElement("span");
      s.className = "bb-num " + cls;
      s.textContent = txt;
      return s;
    };
    board.appendChild(mkNum("bb-deck", p.deck.length));
    board.appendChild(mkNum("bb-hand", p.hand.length));
    board.appendChild(mkNum("bb-home", p.home.length));

    // 自宅（ラベル＋数字）全体をタップしやすいように、広めの当たり判定を用意
    const homeHit = document.createElement("span");
    homeHit.className = "bb-home-hit clickable";
    homeHit.title = "自宅エリアを見る";
    homeHit.addEventListener("click", () => showHome(idx));
    board.appendChild(homeHit);

    div.appendChild(board);
    return div;
  }

  // ---------- ドラッグ＆ドロップ ----------
  let dragging = null;
  const isTouch = window.matchMedia && window.matchMedia("(hover: none)").matches;

  function markDropTargets(on) {
    document.querySelectorAll(".zone-field-mine, .zone-mana-mine, .loc-drop-target").forEach(z => {
      z.classList.toggle("drop-target", on);
      if (!on) z.classList.remove("drop-hover");
    });
  }

  function zone(label, cards, kind) {
    const div = document.createElement("div");
    div.className = "zone zone-" + kind
      + (G.locations && (kind === "field-mine" || kind === "field-enemy") ? " zone-has-locations" : "");
    const lab = document.createElement("div");
    lab.className = "zone-label";
    lab.textContent = label;
    div.appendChild(lab);
    const canAct = interactive();
    const detailOnly = (ci) => App.modal("カード情報", detailNode(ci, [{ label: "閉じる" }]), []);
    // このゾーンの持ち主（バフ判定用）
    let zoneOwner = -1;
    if (kind === "field-mine" || kind === "mana-mine") zoneOwner = viewIdx();
    else if (kind === "field-enemy" || kind === "mana-enemy") zoneOwner = opp(viewIdx());
    const cardOpts = (ci) => {
      const c = cardOf(ci);
      const opts = { rested: ci.rested, sick: ci.sick };
      if (zoneOwner >= 0) {
        opts.buffed = effBP(zoneOwner, ci) > c.bp || effDP(zoneOwner, ci) > c.dp;
        opts.debuffed = effBP(zoneOwner, ci) < c.bp;
      }
      if (kind === "hand") {
        opts.draggable = canAct;
        opts.onDragStart = () => { App.hideHoverPreview(); dragging = ci; markDropTargets(true); };
        opts.onDragEnd = () => { dragging = null; markDropTargets(false); };
        if (isTouch || !canAct) opts.onClick = canAct ? () => handMenu(ci) : () => detailOnly(ci);
      }
      else if (kind === "field-mine") opts.onClick = canAct ? () => myFieldMenu(ci) : () => detailOnly(ci);
      else if (kind === "field-enemy") opts.onClick = () => enemyCardMenu(ci, "field");
      else if (kind === "mana-mine") opts.onClick = () => myManaMenu(ci);
      else if (kind === "mana-enemy") opts.onClick = () => enemyCardMenu(ci, "mana");
      return opts;
    };

    // ロケーション戦：校庭ゾーンは3つの場所に分けて表示する
    if (G.locations && (kind === "field-mine" || kind === "field-enemy")) {
      const wrap = document.createElement("div");
      wrap.className = "zone-cards zone-locations";
      LOCATIONS.forEach(loc => {
        const locCards = cards.filter(ci => ci.loc === loc.id);
        const locDiv = document.createElement("div");
        locDiv.className = "loc-group loc-" + loc.key;
        const locLab = document.createElement("div");
        locLab.className = "loc-label";
        locLab.textContent = loc.name;
        locDiv.appendChild(locLab);
        const locCardsWrap = document.createElement("div");
        locCardsWrap.className = "loc-cards" + (locCards.length === 0 ? " empty" : "");
        locCards.forEach(ci => locCardsWrap.appendChild(App.cardEl(cardOf(ci), cardOpts(ci))));
        locDiv.appendChild(locCardsWrap);
        // 自分の校庭：この場所へ直接ドラッグ＆ドロップして召喚できる
        if (canAct && kind === "field-mine") {
          locDiv.classList.add("loc-drop-target");
          locDiv.addEventListener("dragover", (e) => {
            if (!dragging) return;
            e.preventDefault();
            e.stopPropagation();
            e.dataTransfer.dropEffect = "move";
            locDiv.classList.add("drop-hover");
          });
          locDiv.addEventListener("dragleave", () => locDiv.classList.remove("drop-hover"));
          locDiv.addEventListener("drop", (e) => {
            e.preventDefault();
            e.stopPropagation();
            locDiv.classList.remove("drop-hover");
            if (!dragging) return;
            const ci = dragging;
            dragging = null;
            markDropTargets(false);
            summonFlow(ci, loc.id);
          });
        }
        wrap.appendChild(locDiv);
      });
      div.appendChild(wrap);
    } else {
      const wrap = document.createElement("div");
      wrap.className = "zone-cards" + (kind === "hand" ? " zone-hand" : "");
      if (cards.length === 0) {
        wrap.classList.add("empty");
        wrap.dataset.empty = "（カードなし）";
      }
      cards.forEach(ci => wrap.appendChild(App.cardEl(cardOf(ci), cardOpts(ci))));
      div.appendChild(wrap);
    }

    // ロケーション戦の校庭は、上のloc-group単位でドロップを受け付けるので、
    // ゾーン全体でのドロップ受付はそれ以外のケース（通常の校庭・校舎）のみ
    if (canAct && (kind === "mana-mine" || (kind === "field-mine" && !G.locations))) {
      div.addEventListener("dragover", (e) => {
        if (!dragging) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        div.classList.add("drop-hover");
      });
      div.addEventListener("dragleave", () => div.classList.remove("drop-hover"));
      div.addEventListener("drop", (e) => {
        e.preventDefault();
        div.classList.remove("drop-hover");
        if (!dragging) return;
        const ci = dragging;
        dragging = null;
        markDropTargets(false);
        if (kind === "mana-mine") dropToMana(ci);
        else summonFlow(ci);
      });
    }
    return div;
  }

  function dropToMana(ci) {
    if (amGuest()) { sendIntent({action: "dropToMana", uid: ci.uid }); return; }
    const me = G.players[G.active];
    const c = cardOf(ci);
    if (G.manaPlaced) {
      App.modal("マナは配置済みです", "校舎（マナ）に置けるのは1ターンに1枚だけです。", [{ label: "閉じる" }]);
      return;
    }
    moveCard(me.hand, me.mana, ci);
    G.manaPlaced = true;
    log(`${me.name}：「${c.name}」をマナに置いた（★${manaValue(G.active, ci)}）`);
    renderGame();
  }

  function showHome(idx) {
    const p = G.players[idx];
    const body = document.createElement("div");
    body.className = "modal-cards";
    if (p.home.length === 0) body.textContent = "自宅エリアにカードはありません。";
    p.home.forEach(ci => body.appendChild(App.cardEl(cardOf(ci))));
    App.modal(`${p.name} の自宅エリア（下校したカード）`, body, [{ label: "閉じる" }]);
  }

  // ---------- カード詳細（buttons を渡すと、拡大カードの右側に操作ボタンを並べる） ----------
  function detailNode(ci, buttons) {
    const c = cardOf(ci);
    const owner = ownerOf(ci);
    const eBP = owner >= 0 ? effBP(owner, ci) : c.bp;
    const eDP = owner >= 0 ? effDP(owner, ci) : c.dp;
    const buffed = eBP > c.bp || eDP > c.dp;
    const debuffed = eBP < c.bp;
    const div = document.createElement("div");
    div.className = "card-detail";
    div.appendChild(App.cardEl(c, { buffed, debuffed, sick: ci.sick }));

    const side = document.createElement("div");
    side.className = "detail-side";

    const info = document.createElement("div");
    info.className = "detail-info";
    const kindLabel = { student: "生徒", teacher: "先生", object: "物・その他" }[c.kind] || "";
    const bpStr = eBP !== c.bp ? `<span class="stat-changed">${c.bp} → ${eBP}</span>` : `${c.bp}`;
    const dpStr = eDP !== c.dp ? `<span class="stat-changed">${c.dp} → ${eDP}</span>` : `${c.dp}`;
    info.innerHTML = `
      <b>${c.name}</b><br>
      コスト：${c.cost}　★マナ値：${c.stars}<br>
      BP：${bpStr}　DP：${dpStr}<br>
      種別：${kindLabel}${c.female ? "（女の子）" : ""}<br>
      状態：${ci.sick ? "💤 召喚酔い（このターンは攻撃・効果不可／ブロックは可）" : (ci.rested ? "レスト" : "アクティブ")}
      ${buffed ? `<div class="buff-note">▲ 効果で強化中</div>` : ""}${debuffed ? `<div class="debuff-note">▼ 効果で弱体化中</div>` : ""}
      ${c.effect ? `<div class="effect-box">✨ ${c.effect}</div>` : ""}`;
    side.appendChild(info);

    if (buttons && buttons.length) {
      const acts = document.createElement("div");
      acts.className = "detail-actions";
      buttons.forEach(b => {
        const btn = document.createElement("button");
        btn.className = "btn " + (b.cls || "btn-ghost");
        btn.textContent = b.label;
        btn.addEventListener("click", () => { App.closeModal(); if (b.onClick) b.onClick(); });
        acts.appendChild(btn);
      });
      side.appendChild(acts);
    }

    div.appendChild(side);
    return div;
  }

  // ---------- 手札メニュー（タッチ端末用） ----------
  function handMenu(ci) {
    const me = G.players[G.active];
    const c = cardOf(ci);
    const buttons = [];
    buttons.push({
      label: G.manaPlaced ? "マナに置く（配置済み）" : "🏫 校舎（マナ）に置く",
      cls: G.manaPlaced ? "btn-ghost" : "btn-primary",
      onClick: () => { if (!G.manaPlaced) dropToMana(ci); }
    });
    buttons.push({ label: `⚔ 校庭に出す（コスト ${c.cost}）`, cls: "btn-gold", onClick: () => summonFlow(ci) });
    buttons.push({ label: "閉じる" });
    App.modal("手札のカード", detailNode(ci, buttons), []);
  }

  // ---------- マナ支払い（召喚・レア山札で共用） ----------
  // マナカードは選んだ分だけ丸ごとレストするが、コストを上回った分は「マナ残高」として
  // このターン中は持ち越せる（例：★2のカード1枚でコスト1のカードを2枚出せる）。
  function manaPayFlow(cost, title, okLabel, onPaid) {
    const me = G.players[G.active];
    const bank = me.manaBank || 0;
    const activeMana = me.mana.filter(m => !m.rested);
    const availableActive = activeMana.reduce((s, m) => s + manaValue(G.active, m), 0);
    const totalAvailable = bank + availableActive;

    if (totalAvailable < cost) {
      App.modal("マナが足りません",
        `必要なマナは <b>${cost}</b> ですが、使えるマナは <b>${totalAvailable}</b> です${bank > 0 ? `（マナ残高 ${bank} を含む）` : ""}。<br>校舎にカードを置いてマナを増やしましょう。`,
        [{ label: "閉じる" }]);
      return;
    }
    if (cost <= 0) { onPaid([]); return; }

    // マナ残高だけで足りるなら、カードを休ませずそのまま支払える
    if (bank >= cost) {
      App.modal(title,
        `<div style="text-align:center;">マナ残高 <span class="mana-sum">${bank}</span> から支払います<br><small style="color:var(--text-dim)">支払い後の残高：${bank - cost}</small></div>`,
        [
          { label: okLabel, cls: "btn-gold", onClick: () => { me.manaBank = bank - cost; onPaid([]); } },
          { label: "キャンセル" }
        ]);
      return;
    }

    const remaining = cost - bank;
    const picked = new Set();
    const body = document.createElement("div");
    const sumLine = document.createElement("div");
    const cardsDiv = document.createElement("div");
    cardsDiv.className = "modal-cards";

    const refresh = () => {
      const sum = [...picked].reduce((s, m) => s + manaValue(G.active, m), 0);
      sumLine.innerHTML =
        (bank > 0 ? `マナ残高：<span class="mana-sum">${bank}</span>　` : "") +
        `必要マナ（残り）：<span class="mana-sum">${remaining}</span>　選択中のマナ：<span class="mana-sum">${sum}</span><br><small style="color:var(--text-dim)">レストするマナカードをタップで選択（余った分は残高として持ち越せます）</small>`;
      const okBtn = document.getElementById("pay-ok");
      if (okBtn) okBtn.disabled = sum < remaining;
    };

    activeMana.forEach(m => {
      const el = App.cardEl(cardOf(m), {
        onClick: () => {
          if (picked.has(m)) { picked.delete(m); el.classList.remove("picked"); }
          else { picked.add(m); el.classList.add("picked"); }
          refresh();
        }
      });
      cardsDiv.appendChild(el);
    });

    body.appendChild(sumLine);
    body.appendChild(cardsDiv);

    App.modal(title, body, [
      { label: okLabel, cls: "btn-gold", keepOpen: true, onClick: () => {
          const sum = [...picked].reduce((s, m) => s + manaValue(G.active, m), 0);
          if (sum < remaining) return;
          App.closeModal();
          me.manaBank = bank + sum - cost;
          onPaid([...picked]);
        } },
      { label: "キャンセル" }
    ]);
    const btns = document.querySelectorAll("#modal-box .modal-actions .btn");
    if (btns[0]) btns[0].id = "pay-ok";
    refresh();
  }

  // ---------- 召喚 ----------
  // presetLoc: ロケーション戦で、特定の場所へドラッグ＆ドロップした場合はここに場所IDが入り、選択モーダルを省略する
  function summonFlow(ci, presetLoc) {
    const c = cardOf(ci);
    manaPayFlow(c.cost, `「${c.name}」を召喚：マナを選ぶ`, "召喚する", (mana) => {
      if (G.locations) {
        if (presetLoc != null) {
          if (amGuest()) { sendIntent({action: "summon", cardUid: ci.uid, manaUids: mana.map(m => m.uid), loc: presetLoc }); return; }
          doSummon(ci, mana, presetLoc);
          return;
        }
        chooseLocation(`「${c.name}」をどこに召喚しますか？`, (loc) => {
          if (amGuest()) { sendIntent({action: "summon", cardUid: ci.uid, manaUids: mana.map(m => m.uid), loc }); return; }
          doSummon(ci, mana, loc);
        });
        return;
      }
      if (amGuest()) { sendIntent({action: "summon", cardUid: ci.uid, manaUids: mana.map(m => m.uid) }); return; }
      doSummon(ci, mana);
    });
  }

  // ロケーション戦：召喚先の場所を選ばせる（3択モーダル）
  function chooseLocation(title, cb) {
    const body = document.createElement("div");
    body.className = "loc-choice";
    LOCATIONS.forEach(loc => {
      const btn = document.createElement("button");
      btn.className = "btn btn-gold loc-choice-btn";
      btn.textContent = loc.name;
      btn.onclick = () => { App.closeModal(); cb(loc.id); };
      body.appendChild(btn);
    });
    App.modal(title, body, [{ label: "キャンセル" }]);
  }

  function doSummon(ci, manaToRest, loc) {
    const me = G.players[G.active];
    const c = cardOf(ci);
    manaToRest.forEach(m => m.rested = true);
    if (G.locations) ci.loc = loc;
    moveCard(me.hand, me.field, ci);
    if (ONE_TURN_ONLY.has(ci.cid)) {
      log(`${me.name}：「${c.name}」を校庭に出した！（このターンだけ攻撃可能。ターン終了時に下校します）`);
    } else {
      ci.sick = true; // 召喚酔い：このターンは攻撃・効果不可（ブロックは可）
      log(`${me.name}：「${c.name}」を校庭に出した！（このターンは攻撃・効果発動できません）`);
    }
    renderGame();
  }

  // ---------- レア山札から引く ----------
  function rareDrawFlow() {
    if (!G.rareDeck.length || G.rareDrawnThisTurn) return;
    manaPayFlow(rareCost(), `レア山札から1枚引く（マナ${rareCost()}）`, "引く！", (mana) => {
      if (amGuest()) { sendIntent({action: "rareDraw", manaUids: mana.map(m => m.uid) }); return; }
      applyRareDraw(mana);
    });
  }

  // ホストのみが呼ぶ：実際にレア山札を引く処理（引いたのがゲストなら専用メッセージで実カードを知らせる）
  function applyRareDraw(manaToRest) {
    manaToRest.forEach(m => m.rested = true);
    const ci = G.rareDeck.pop();
    G.players[G.active].hand.push(ci);
    G.rareDrawnThisTurn = true;
    log(`${pname(G.active)}：マナ${rareCost()}を消費してレア山札から1枚引いた！（残り${G.rareDeck.length}枚）`);
    renderGame();
    revealRareDraw(G.active, ci);
  }

  // 引いた本人にだけ実際のカードを見せる（自分＝ローカル演出、相手＝ゲストなら専用メッセージ）
  function revealRareDraw(drawerIdx, ci) {
    if (!G.online || drawerIdx === 0) { showRareReveal(ci); return; }
    Net.send({ type: "reveal", kind: "rareDraw", card: ci });
  }

  function showRareReveal(ci) {
    const c = cardOf(ci);
    // 専用の全画面演出オーバーレイ
    const ov = document.createElement("div");
    ov.className = "rare-cinema";
    ov.innerHTML = `
      <div class="rc-flash"></div>
      <div class="rc-rays"></div>
      <div class="rc-glow"></div>
      <div class="rc-sparkles">${Array.from({ length: 14 }).map((_, i) => `<span style="--i:${i}"></span>`).join("")}</div>
      <div class="rc-banner"><span>✦ RARE ✦</span></div>
    `;
    const stage = document.createElement("div");
    stage.className = "rc-card-stage";
    const cardWrap = document.createElement("div");
    cardWrap.className = "rc-card";
    cardWrap.appendChild(App.cardEl(c));
    const shine = document.createElement("div");
    shine.className = "rc-card-shine";
    cardWrap.appendChild(shine);
    stage.appendChild(cardWrap);
    ov.appendChild(stage);

    const nameEl = document.createElement("div");
    nameEl.className = "rc-name";
    nameEl.textContent = c.name;
    ov.appendChild(nameEl);

    const btn = document.createElement("button");
    btn.className = "rc-btn";
    btn.textContent = "手札に加える";
    btn.onclick = () => ov.remove();
    ov.appendChild(btn);

    document.body.appendChild(ov);
  }

  // ---------- カード移動・破壊 ----------
  function moveCard(from, to, ci) {
    const idx = from.indexOf(ci);
    if (idx >= 0) from.splice(idx, 1);
    to.push(ci);
  }

  // カードを破壊して自宅へ（道連れ効果をキューへ）
  function destroyCard(ownerIdx, ci, reason) {
    const p = G.players[ownerIdx];
    if (p.field.includes(ci)) moveCard(p.field, p.home, ci);
    else if (p.mana.includes(ci)) moveCard(p.mana, p.home, ci);
    else return;
    log(`「${cardOf(ci).name}」は下校した（${reason}）`);
    if (REVENGE.has(ci.cid)) pendingRevenge.push({ ownerIdx, ci });
  }

  // 破壊時の道連れ効果を順番に処理
  function resolveRevenge(after) {
    if (!pendingRevenge.length) { if (after) after(); return; }
    const { ownerIdx, ci } = pendingRevenge.shift();
    const enIdx = opp(ownerIdx);
    const targets = [...G.players[enIdx].field, ...G.players[enIdx].mana];
    if (!targets.length) { log(`「${cardOf(ci).name}」の道連れ：対象なし`); return resolveRevenge(after); }
    // CPUの道連れは自動（相手の一番強いカードを破壊）
    if (G.vsCPU && ownerIdx === G.cpuIdx) {
      const pool = G.players[enIdx].field.length ? G.players[enIdx].field : G.players[enIdx].mana;
      const t = pool.slice().sort((a, b) => effBP(enIdx, b) - effBP(enIdx, a))[0];
      log(`「${cardOf(ci).name}」の道連れ：相手の「${cardOf(t).name}」を破壊！`);
      destroyCard(enIdx, t, `${cardOf(ci).name}の道連れ`);
      renderGame();
      return resolveRevenge(after);
    }
    chooseCard(targets, `「${cardOf(ci).name}」の効果：相手のカードを1枚破壊`, (t) => {
      destroyCard(enIdx, t, `${cardOf(ci).name}の道連れ`);
      renderGame();
      resolveRevenge(after);
    }, { note: `${pname(ownerIdx)} が破壊するカードを選びます`, cancelLabel: "破壊しない" });
  }

  // ---------- 汎用カード選択 ----------
  function chooseCard(list, title, cb, opts = {}) {
    const body = document.createElement("div");
    if (opts.note) {
      const n = document.createElement("div");
      n.style.cssText = "text-align:center;margin-bottom:6px;color:var(--text-dim);font-size:12.5px;";
      n.textContent = opts.note;
      body.appendChild(n);
    }
    const cardsDiv = document.createElement("div");
    cardsDiv.className = "modal-cards";
    list.forEach(ci => {
      const el = App.cardEl(cardOf(ci), {
        rested: ci.rested,
        onClick: () => { App.closeModal(); cb(ci); }
      });
      // ロケーション戦：校庭のカードはどの場所にいるか分かるようタグを付ける（マナのカードは対象外）
      if (G.locations && ci.loc != null) {
        const w = document.createElement("div");
        w.className = "choose-card-wrap";
        const tag = document.createElement("div");
        tag.className = "choose-card-loctag";
        tag.textContent = LOCATIONS[ci.loc].name;
        w.appendChild(tag);
        w.appendChild(el);
        cardsDiv.appendChild(w);
      } else {
        cardsDiv.appendChild(el);
      }
    });
    body.appendChild(cardsDiv);
    App.modal(title, body, [{ label: opts.cancelLabel || "やめる", onClick: () => { if (opts.onCancel) opts.onCancel(); } }]);
  }

  // 今日の校則「停電」：レストして発動する効果は1ターンに1回まで
  function blackoutBlocked() { return !!(G.rule && G.rule.id === "blackout" && G.actEffectUsedThisTurn); }

  // ---------- 起動効果（レストして発動） ----------
  function actEffect(ci) {
    if (blackoutBlocked()) {
      App.modal("停電", "今日は停電のため、レストして発動する効果は1ターンに1回までです。", [{ label: "閉じる" }]);
      return;
    }
    if (G.rule && G.rule.id === "blackout") G.actEffectUsedThisTurn = true;
    switch (ci.cid) {
      case "printgun":
      case "kochosensei": return effDraw(ci);
      case "miyano": return effMiyano(ci);
      case "taifu": return effTaifu(ci);
      case "hakushu": return effHakushu(ci);
      case "kurihara": return effKurihara(ci);
      case "jijitsu": return effJijitsu(ci);
      case "onda": return effOnda(ci);
      case "hinan": return effHinan(ci);
      case "daisouji": return effDaisouji(ci);
      case "kurasugae": return effKurasugae(ci);
    }
  }

  function effDraw(ci) {
    const p = G.players[G.active];
    if (!p.deck.length) { App.modal("山札がありません", "引くカードがありません。", [{ label: "閉じる" }]); return; }
    if (amGuest()) { sendIntent({action: "actEffect", uid: ci.uid, sub: "draw" }); return; }
    applyDraw(ci);
  }
  function applyDraw(ci) {
    const p = G.players[G.active];
    ci.rested = true;
    p.hand.push(p.deck.pop());
    log(`✨「${cardOf(ci).name}」の効果：山札から1枚引いた（残り${p.deck.length}枚）`);
    renderGame();
  }

  function effMiyano(ci) {
    const en = opp(G.active);
    const targets = G.players[en].mana;
    if (!targets.length) { App.modal("対象なし", "相手の校舎（マナ）にカードがありません。", [{ label: "閉じる" }]); return; }
    chooseCard(targets, "破壊する相手の校舎カードを選ぶ", (t) => {
      if (amGuest()) { sendIntent({action: "actEffect", uid: ci.uid, sub: "miyano", targetUid: t.uid }); return; }
      applyMiyano(ci, t);
    });
  }
  function applyMiyano(ci, t) {
    const en = opp(G.active);
    ci.rested = true;
    log(`✨「${cardOf(ci).name}」の効果発動！`);
    destroyCard(en, t, `${cardOf(ci).name}の効果`);
    resolveRevenge(() => renderGame());
  }

  function effTaifu(ci) {
    const me = G.players[G.active];
    const students = me.hand.filter(h => cardOf(h).kind === "student");
    if (!students.length) { App.modal("対象なし", "手札に生徒カードがありません。", [{ label: "閉じる" }]); return; }
    chooseCard(students, "校舎（マナ）に出す生徒カードを選ぶ", (t) => {
      if (amGuest()) { sendIntent({action: "actEffect", uid: ci.uid, sub: "taifu", targetUid: t.uid }); return; }
      applyTaifu(ci, t);
    });
  }
  function applyTaifu(ci, t) {
    const me = G.players[G.active];
    ci.rested = true;
    moveCard(me.hand, me.mana, t);
    log(`✨「${cardOf(ci).name}」の効果：「${cardOf(t).name}」を校舎に出した`);
    renderGame();
  }

  function effHakushu(ci) {
    const all = [...G.players[0].field, ...G.players[1].field].filter(x => x !== ci);
    if (!all.length) { App.modal("対象なし", "場に対象カードがありません。", [{ label: "閉じる" }]); return; }
    chooseCard(all, "BPを700下げるカードを選ぶ", (t) => {
      if (amGuest()) { sendIntent({action: "actEffect", uid: ci.uid, sub: "hakushu", targetUid: t.uid }); return; }
      applyHakushu(ci, t);
    }, { note: "自分・相手どちらのカードでも選べます" });
  }
  function applyHakushu(ci, t) {
    ci.rested = true;
    t.tempBpDown = (t.tempBpDown || 0) + 700;
    t._dbfBy = G.active;
    log(`✨「${cardOf(ci).name}」の効果：「${cardOf(t).name}」のBPを700下げた（このターン）`);
    renderGame();
  }

  // 大掃除の号令：自陣の物カードの数×200、相手カード1枚のBPを下げる
  function effDaisouji(ci) {
    const en = opp(G.active);
    const targets = G.players[en].field;
    if (!targets.length) { App.modal("対象なし", "相手の校庭にカードがありません。", [{ label: "閉じる" }]); return; }
    chooseCard(targets, "BPを下げる相手カードを選ぶ", (t) => {
      if (amGuest()) { sendIntent({action: "actEffect", uid: ci.uid, sub: "daisouji", targetUid: t.uid }); return; }
      applyDaisouji(ci, t);
    });
  }
  function applyDaisouji(ci, t) {
    const own = G.players[G.active];
    ci.rested = true;
    const count = own.field.filter(x => cardOf(x).kind === "object").length;
    const reduce = count * 200;
    t.tempBpDown = (t.tempBpDown || 0) + reduce;
    t._dbfBy = G.active;
    log(`✨「${cardOf(ci).name}」の効果：物カード${count}枚分、「${cardOf(t).name}」のBPを${reduce}下げた（このターン）`);
    renderGame();
  }

  // クラス替えの発表：自陣の生徒が4人以上いるなら、自陣の生徒全員DP+1
  function effKurasugae(ci) {
    if (amGuest()) { sendIntent({action: "actEffect", uid: ci.uid, sub: "kurasugae" }); return; }
    applyKurasugae(ci);
  }
  function applyKurasugae(ci) {
    const own = G.players[G.active];
    ci.rested = true;
    const students = own.field.filter(x => cardOf(x).kind === "student");
    if (students.length >= 4) {
      students.forEach(x => { x.tempDpUp = (x.tempDpUp || 0) + 1; x._buffBy = G.active; });
      log(`✨「${cardOf(ci).name}」の効果：生徒${students.length}人、全員DP+1した（このターン）`);
    } else {
      log(`✨「${cardOf(ci).name}」の効果：自陣の生徒が4人未満のため不発`);
    }
    renderGame();
  }

  function effKurihara(ci) {
    if (amGuest()) { sendIntent({action: "actEffect", uid: ci.uid, sub: "kurihara" }); return; }
    applyKurihara(ci);
  }
  function applyKurihara(ci) {
    const en = opp(G.active);
    ci.rested = true;
    log(`✨「${cardOf(ci).name}」の効果：相手の手札を確認した`);
    renderGame();
    revealHand(G.active, en);
  }

  // 発動者(activatorIdx)にだけ、対象(targetIdx)の手札を実データで見せる
  // 発動者がゲストなら専用メッセージで送る（通常のブロードキャストは伏せたまま）
  function revealHand(activatorIdx, targetIdx) {
    const cards = G.players[targetIdx].hand;
    if (!G.online || activatorIdx === 0) { showHandRevealModal(pname(targetIdx), cards); return; }
    Net.send({ type: "reveal", kind: "kurihara", targetName: pname(targetIdx), cards });
  }
  function showHandRevealModal(targetName, cards) {
    const body = document.createElement("div");
    body.className = "modal-cards";
    if (!cards.length) body.textContent = "相手の手札は空です。";
    cards.forEach(h => body.appendChild(App.cardEl(cardOf(h))));
    App.modal(`相手（${targetName}）の手札`, body, [{ label: "閉じる" }]);
  }

  // 信じがたい事実：レストしたターン、場の生徒カード全員のBP−500
  function effJijitsu(ci) {
    if (amGuest()) { sendIntent({ action: "actEffect", uid: ci.uid, sub: "jijitsu" }); return; }
    applyJijitsu(ci);
  }
  function applyJijitsu(ci) {
    ci.rested = true;
    let count = 0;
    [0, 1].forEach(i => {
      G.players[i].field.forEach(x => {
        if (cardOf(x).kind === "student") {
          x.tempBpDown = (x.tempBpDown || 0) + 500;
          x._dbfBy = G.active;
          count++;
        }
      });
    });
    log(`✨「${cardOf(ci).name}」の効果：生徒カード${count}枚のBPを500下げた（このターン）`);
    renderGame();
  }

  // 温田さん：自分の校庭の「休んでゲームしまくってる 高橋くん」を「イメチェンした 高橋くん」に変える
  function effOnda(ci) {
    const me = G.players[G.active];
    const takahashi = me.field.find(x => x.cid === "takahashi");
    if (!takahashi) { App.modal("対象なし", "自分の校庭に「休んでゲームしまくってる 高橋くん」がいません。", [{ label: "閉じる" }]); return; }
    if (amGuest()) { sendIntent({ action: "actEffect", uid: ci.uid, sub: "onda" }); return; }
    applyOnda(ci);
  }
  function applyOnda(ci) {
    const me = G.players[G.active];
    const idx = me.field.findIndex(x => x.cid === "takahashi");
    if (idx < 0) return;
    const old = me.field[idx];
    const evolved = inst("takahashi2");
    evolved.rested = old.rested; // 状態（レスト・召喚酔い）は引き継ぐ
    evolved.sick = old.sick;
    evolved.loc = old.loc; // ロケーション戦：場所も引き継ぐ（忘れると場所フィルタで非表示になる）
    me.field[idx] = evolved;
    ci.rested = true;
    log(`✨「${cardOf(ci).name}」の効果：「休んでゲームしまくってる 高橋くん」が「イメチェンした 高橋くん」に変身！！`);
    renderGame();
    // 変身演出（旧カード ⇒ 新カード）
    const wrap = document.createElement("div");
    wrap.className = "atk-announce";
    const title = document.createElement("div");
    title.className = "aa-title";
    title.textContent = "✨ イメチェン！！ ✨";
    wrap.appendChild(title);
    const row = document.createElement("div");
    row.className = "aa-row";
    const a = App.cardEl(App.getCard("takahashi")); a.classList.add("aa-card");
    row.appendChild(a);
    const arrow = document.createElement("div"); arrow.className = "aa-arrow"; arrow.textContent = "⇒";
    row.appendChild(arrow);
    const b = App.cardEl(App.getCard("takahashi2")); b.classList.add("aa-card");
    row.appendChild(b);
    wrap.appendChild(row);
    centerToast(wrap);
    setTimeout(hideToast, 2400);
  }

  // 避難訓練：校庭にあるカード1枚を持ち主の校舎（マナ）へ移動する
  function effHinan(ci) {
    const targets = [...G.players[0].field, ...G.players[1].field].filter(x => x !== ci);
    if (!targets.length) { App.modal("対象なし", "校庭に対象カードがありません。", [{ label: "閉じる" }]); return; }
    chooseCard(targets, "校舎へ移動させるカードを選ぶ", (t) => {
      if (amGuest()) { sendIntent({ action: "actEffect", uid: ci.uid, sub: "hinan", targetUid: t.uid }); return; }
      applyHinan(ci, t);
    }, { note: "自分・相手どちらの校庭のカードでも選べます（持ち主の校舎へ移動）" });
  }
  function applyHinan(ci, t) {
    const owner = ownerOf(t);
    if (owner < 0) return;
    ci.rested = true;
    moveCard(G.players[owner].field, G.players[owner].mana, t);
    log(`✨「${cardOf(ci).name}」の効果：「${cardOf(t).name}」は${pname(owner)}の校舎へ移動（避難）した`);
    renderGame();
  }

  // ---------- 自分の校庭カードメニュー ----------
  function myFieldMenu(ci) {
    const buttons = [];
    if (!ci.rested && !ci.sick) {
      if (effDP(G.active, ci) > 0) {
        buttons.push({ label: `🏫 相手の校舎に直接攻撃（DP ${effDP(G.active, ci)}）`, cls: "btn-danger", onClick: () => {
          if (amGuest()) { sendIntent({action: "directAttack", uid: ci.uid }); return; }
          directAttack(ci);
        } });
      }
      buttons.push({ label: "⚔ 相手のカードに攻撃", cls: "btn-primary", onClick: () => chooseAttackTarget(ci) });
      if (ACTIVATED.has(ci.cid)) buttons.push({ label: "✨ " + ACT_LABEL[ci.cid], cls: "btn-gold", onClick: () => actEffect(ci) });
    }
    buttons.push({ label: "閉じる" });
    const title = ci.sick ? "自分の校庭のカード（💤 召喚酔い中）" : "自分の校庭のカード";
    App.modal(title, detailNode(ci, buttons), []);
  }

  function enemyCardMenu(ci, zoneKind) {
    App.modal(`相手の${zoneKind === "mana" ? "校舎（マナ）" : "校庭"}のカード`, detailNode(ci, [{ label: "閉じる" }]), []);
  }

  function myManaMenu(ci) {
    App.modal("自分の校舎（マナ）のカード", detailNode(ci, [{ label: "閉じる" }]), []);
  }

  // ---------- 直接攻撃 ----------
  function directAttack(atk, onDone) {
    const me = G.active, en = opp(me);
    const a = cardOf(atk);
    atk.rested = true;
    log(`${pname(me)}：「${a.name}」が相手の校舎に直接攻撃！`);
    let dealt = 0;
    const finish = () => {
      renderGame();
      if (dealt > 0) showDamagePop(en, dealt);
      const after = () => { checkWin(); if (onDone) onDone(); };
      if (dealt > 0) setTimeout(after, 550); else after();
    };

    const dealDamage = () => {
      const dmg = effDP(me, atk);
      G.players[en].life -= dmg;
      dealt = dmg;
      log(`直撃！ ${pname(en)} の校舎に ${dmg} ダメージ（残りライフ ${Math.max(0, G.players[en].life)}）`);
    };

    if (isUnblockable(atk)) {
      log(`「${a.name}」の攻撃はブロックされない！`);
      dealDamage();
      resolveRevenge(finish);
      return;
    }
    askBlock(en, atk, (blocker) => {
      if (blocker) {
        blocker.rested = true;
        log(`${pname(en)}：「${cardOf(blocker).name}」がブロック！`);
        battle(atk, blocker);
        handleMogi(en, blocker);
      } else {
        dealDamage();
      }
      resolveRevenge(finish);
    });
  }

  // 校舎への直撃演出：ダメージ数値のポップ＋（自分が受けた場合は）画面の揺れ
  function showDamagePop(targetIdx, amount) {
    const isViewerHit = targetIdx === viewIdx();
    const strip = document.querySelector(isViewerHit ? ".strip-mine" : ".strip-enemy");
    if (strip) {
      const pop = document.createElement("div");
      pop.className = "dmg-pop " + (isViewerHit ? "dmg-bad" : "dmg-good");
      pop.textContent = "-" + amount;
      strip.appendChild(pop);
      setTimeout(() => pop.remove(), 1100);
    }
    if (isViewerHit) {
      const r = root();
      r.classList.remove("shake");
      void r.offsetWidth;
      r.classList.add("shake");
      setTimeout(() => r.classList.remove("shake"), 420);
    }
  }

  // ---------- カードへの攻撃 ----------
  function chooseAttackTarget(atk) {
    const me = G.active, en = opp(me);
    const targets = G.players[en].field.filter(t => sameLoc(t, atk));
    if (targets.length === 0) {
      App.modal("攻撃できません", G.locations ? "同じ場所に相手カードがいません。" : "相手の校庭にカードがいません。", [{ label: "閉じる" }]);
      return;
    }
    const body = document.createElement("div");
    body.innerHTML = `<small style="color:var(--text-dim)">攻撃する相手カードをタップ</small>`;
    const cardsDiv = document.createElement("div");
    cardsDiv.className = "modal-cards";
    targets.forEach(t => {
      cardsDiv.appendChild(App.cardEl(cardOf(t), {
        rested: t.rested,
        onClick: () => {
          App.closeModal();
          if (amGuest()) { sendIntent({action: "attackCard", atkUid: atk.uid, targetUid: t.uid }); return; }
          attackCard(atk, t);
        }
      }));
    });
    body.appendChild(cardsDiv);
    App.modal(`「${cardOf(atk).name}」の攻撃対象を選ぶ`, body, [{ label: "キャンセル" }]);
  }

  function attackCard(atk, target, onDone) {
    const me = G.active, en = opp(me);
    const a = cardOf(atk);
    atk.rested = true;
    log(`${pname(me)}：「${a.name}」が「${cardOf(target).name}」に攻撃！`);
    const finish = () => { renderGame(); checkWin(); if (onDone) onDone(); };

    if (isUnblockable(atk)) {
      log(`「${a.name}」の攻撃はブロックされない！`);
      battle(atk, target);
      resolveRevenge(finish);
      return;
    }
    askBlock(en, atk, (blocker) => {
      if (blocker) {
        blocker.rested = true;
        log(`${pname(en)}：「${cardOf(blocker).name}」が身代わりブロック！`);
        battle(atk, blocker);
        handleMogi(en, blocker);
      } else {
        battle(atk, target);
      }
      resolveRevenge(finish);
    }, target);
  }

  // 浮きヘルの茂木：ブロック成功（生存）でアクティブに戻る
  function handleMogi(defIdx, blocker) {
    if (blocker && blocker.cid === "mogi" && G.players[defIdx].field.includes(blocker)) {
      blocker.rested = false;
      log(`「${cardOf(blocker).name}」はブロック成功でアクティブに戻った！`);
    }
  }

  // ---------- ブロック確認 ----------
  function askBlock(defenderIdx, atk, cb, excluded) {
    const blockers = G.players[defenderIdx].field.filter(c => !c.rested && c !== excluded && sameLoc(c, atk));
    if (blockers.length === 0) { cb(null); return; }

    // CPUが防御側なら自動でブロック判断
    if (G.vsCPU && defenderIdx === G.cpuIdx) {
      const b = cpuChooseBlocker(atk, excluded);
      setTimeout(() => cb(b), 500);
      return;
    }

    // オンライン対戦で防御側がゲストなら、選択はゲストに委任する（往復が必要）
    // askBlockは常にホスト側で実行されるので、ここに来るのはdefenderIdx===1(ゲスト)のケース
    if (G.online && defenderIdx === 1) {
      _pendingBlockCb = cb;
      Net.send({
        type: "blockChoiceRequest",
        atkUid: atk.uid,
        excludedUid: excluded ? excluded.uid : null,
        blockerUids: blockers.map(b => b.uid)
      });
      return;
    }

    showBlockChoiceModal(defenderIdx, atk, blockers, excluded, cb);
  }

  // ブロック確認モーダルの共通表示（ホストが自分で防御する時／ゲストが選ぶ時の両方から呼ばれる）
  function showBlockChoiceModal(defenderIdx, atk, blockers, excluded, cb) {
    const atkBp = effBP(G.active, atk);
    const atkDp = effDP(G.active, atk);
    const who = G.vsCPU ? "CPU" : (G.online ? pname(G.active) : pname(G.active));

    const body = document.createElement("div");

    // 攻撃側の情報（誰が誰に攻撃したか、カード＋⇒で可視化）
    const header = document.createElement("div");
    header.className = "block-header";
    if (!G.vsCPU && !G.online) {
      const pass = document.createElement("div");
      pass.className = "block-pass";
      pass.innerHTML = `📢 <b>${pname(defenderIdx)}</b> に画面を見せてください`;
      header.appendChild(pass);
    }
    header.appendChild(attackToastNode(who, atk, excluded || null));
    const statsLine = document.createElement("div");
    statsLine.className = "block-stats-line";
    statsLine.innerHTML =
      `BP <b>${atkBp}</b> ／ DP <b>${atkDp}</b>　` +
      (excluded
        ? `ブロックしないと「${cardOf(excluded).name}」と戦闘`
        : `ブロックしないと校舎に <b>${atkDp}</b> ダメージ`);
    header.appendChild(statsLine);
    const sub = document.createElement("div");
    sub.className = "block-sub";
    sub.textContent = "ブロックするカードを選ぶ（BPが高い方が勝ち）";
    header.appendChild(sub);
    body.appendChild(header);

    // ブロック候補（各カードにBPと勝敗予測）
    const grid = document.createElement("div");
    grid.className = "block-grid";
    blockers.forEach(b => {
      const cell = document.createElement("div");
      cell.className = "block-cell";
      cell.appendChild(App.cardEl(cardOf(b), {
        onClick: () => { App.closeModal(); cb(b); }
      }));
      const bbp = battleBP(defenderIdx, b, atk);
      let outcome, cls;
      if (bbp > atkBp) { outcome = "✔ 勝てる"; cls = "win"; }
      else if (bbp === atkBp) { outcome = "△ 相打ち"; cls = "trade"; }
      else { outcome = "✖ 負ける"; cls = "lose"; }
      const cap = document.createElement("div");
      cap.className = "block-cap";
      cap.innerHTML = `<div class="bc-bp">BP ${bbp}</div><div class="bc-out ${cls}">${outcome}</div>`;
      cell.appendChild(cap);
      grid.appendChild(cell);
    });
    body.appendChild(grid);

    App.modal("ブロック確認", body, [
      { label: "ブロックしない", cls: "btn-danger", onClick: () => cb(null) }
    ]);
  }

  // ---------- ホスト↔ゲスト往復が必要な選択（ブロック・鍵） ----------
  let _pendingBlockCb = null; // ホスト側：ゲストへ委任した「ブロック選択」の待ち先コールバック
  let _pendingKagiCb = null;  // ホスト側：ゲストへ委任した「鍵の選択」の待ち先コールバック

  // ゲスト側：ホストから鍵の選択を求められた
  function handleKagiChoiceRequest(msg) {
    const targets = msg.targetUids.map(findByUid).filter(Boolean);
    chooseCard(targets, "🔑「結局、カバンの底にある鍵」の効果", (t) => {
      Net.send({ type: "kagiChoice", targetUid: t.uid });
    }, {
      note: "相手のカード1枚をレスト状態にできます", cancelLabel: "使わない",
      onCancel: () => Net.send({ type: "kagiChoice", targetUid: null })
    });
  }

  // ホスト側：ゲストから鍵の選択の返信が届いた
  function handleKagiChoiceResponse(msg) {
    const cb = _pendingKagiCb;
    _pendingKagiCb = null;
    if (!cb) return;
    cb(msg.targetUid ? findByUid(msg.targetUid) : null);
  }

  // ゲスト側：ホストからブロック選択を求められた
  function handleBlockChoiceRequest(msg) {
    const atk = findByUid(msg.atkUid);
    const excluded = msg.excludedUid ? findByUid(msg.excludedUid) : null;
    const blockers = msg.blockerUids.map(findByUid).filter(Boolean);
    showBlockChoiceModal(1, atk, blockers, excluded, (blocker) => {
      Net.send({ type: "blockChoice", blockerUid: blocker ? blocker.uid : null });
    });
  }

  // ホスト側：ゲストからブロック選択の返信が届いた
  function handleBlockChoiceResponse(msg) {
    const cb = _pendingBlockCb;
    _pendingBlockCb = null;
    if (!cb) return;
    cb(msg.blockerUid ? findByUid(msg.blockerUid) : null);
  }

  // ---------- 戦闘 ----------
  function battle(atk, def) {
    const me = G.active, en = opp(me);
    const a = cardOf(atk), d = cardOf(def);
    const abp = battleBP(me, atk, def);
    const dbp = battleBP(en, def, atk);
    log(`戦闘：「${a.name}」BP${abp} vs「${d.name}」BP${dbp}`);
    if (abp > dbp) {
      destroyCard(en, def, "戦闘");
    } else if (abp < dbp) {
      destroyCard(me, atk, "戦闘");
    } else {
      destroyCard(en, def, "相打ち");
      destroyCard(me, atk, "相打ち");
    }
  }

  // ============================================
  //  CPU（プレイヤー2）のAI
  // ============================================
  // --- ブロック判断（CPUが防御側） ---
  function cpuChooseBlocker(atk, excluded) {
    const cpu = G.cpuIdx, human = opp(cpu);
    const blockers = G.players[cpu].field.filter(c => !c.rested && c !== excluded && sameLoc(c, atk));
    if (!blockers.length) return null;
    const atkBp = effBP(human, atk);
    const isFace = !excluded;
    // ① 生き残って相手を倒せるブロッカー（最小BPで無駄なく）
    const winners = blockers
      .filter(b => battleBP(cpu, b, atk) > atkBp)
      .sort((a, b) => effBP(cpu, a) - effBP(cpu, b));
    if (winners.length) return winners[0];
    // ② 直接攻撃が致死級（受けるとライフ2以下になる）なら、最弱カードで身代わりブロック
    if (isFace) {
      const dmg = effDP(human, atk);
      if (G.players[cpu].life <= dmg || G.players[cpu].life - dmg <= 2) {
        return blockers.slice().sort((a, b) => effBP(cpu, a) - effBP(cpu, b))[0];
      }
    }
    return null;
  }

  // 中央にCPUの行動を短時間表示（1手ずつ見えるように）。文字列でもDOMノードでもOK
  function centerToast(content) {
    let el = document.getElementById("cpu-toast");
    if (!el) { el = document.createElement("div"); el.id = "cpu-toast"; document.body.appendChild(el); }
    el.innerHTML = "";
    if (typeof content === "string") el.textContent = content;
    else el.appendChild(content);
    el.classList.remove("show"); void el.offsetWidth; el.classList.add("show");
  }
  function hideToast() {
    const el = document.getElementById("cpu-toast");
    if (el) el.classList.remove("show");
  }

  // 「攻撃元カード ⇒ 攻撃先カード／校舎」を可視化するノード
  function attackToastNode(who, atkCi, targetCi) {
    const wrap = document.createElement("div");
    wrap.className = "atk-announce";
    const title = document.createElement("div");
    title.className = "aa-title";
    title.textContent = `${who}の攻撃！`;
    wrap.appendChild(title);
    const row = document.createElement("div");
    row.className = "aa-row";
    const a = App.cardEl(cardOf(atkCi)); a.classList.add("aa-card");
    row.appendChild(a);
    const arrow = document.createElement("div"); arrow.className = "aa-arrow"; arrow.textContent = "⇒";
    row.appendChild(arrow);
    if (targetCi) {
      const t = App.cardEl(cardOf(targetCi)); t.classList.add("aa-card");
      row.appendChild(t);
    } else {
      const sc = document.createElement("div");
      sc.className = "aa-school";
      sc.innerHTML = `<div class="aa-school-ico">🏫</div><div class="aa-school-txt">校舎</div>`;
      row.appendChild(sc);
    }
    wrap.appendChild(row);
    return wrap;
  }

  // --- CPUターンの進行（1手ずつ中央に表示しながら） ---
  function runCpuTurn() {
    if (G.winner !== null) return;
    setTimeout(cpuPhaseMana, 350);
  }

  function cpuPhaseMana() {
    if (G.winner !== null) return;
    const name = cpuPlaceMana();
    if (name) { renderGame(); centerToast(`CPUが「${name}」をマナに置いた`); setTimeout(cpuPhaseRareDraw, 1250); }
    else cpuPhaseRareDraw();
  }

  // CPUもマナに余裕があれば「転校生を迎える」（レア山札）を使う
  function cpuPhaseRareDraw() {
    if (G.winner !== null) return;
    if (cpuRareDrawIfGood()) {
      renderGame();
      centerToast(`🌟 CPUが転校生を迎えた！（レア山札から1枚）`);
      setTimeout(cpuPhaseSummon, 1350);
      return;
    }
    cpuPhaseSummon();
  }

  function cpuRareDrawIfGood() {
    if (!G.rareDeck.length || G.rareDrawnThisTurn) return false;
    const cost = rareCost();
    const p = G.players[G.cpuIdx];
    const bank = p.manaBank || 0;
    const activeMana = p.mana.filter(m => !m.rested);
    const avail = bank + activeMana.reduce((s, m) => s + manaValue(G.cpuIdx, m), 0);
    if (avail < cost) return false;
    // 引く条件：マナに余裕がある（レア後も2マナ残る）か、手札に出せるカードがない
    const anyPlayable = p.hand.some(h => { const c = cardOf(h); return c.cost <= avail && (c.bp > 0 || c.dp > 0 || c.effect); });
    if (!(avail >= cost + 2 || !anyPlayable)) return false;
    // 支払い（小さいマナから。残高も使う）
    const remaining = Math.max(0, cost - bank);
    const sorted = activeMana.slice().sort((a, b) => manaValue(G.cpuIdx, a) - manaValue(G.cpuIdx, b));
    let acc = 0; const toRest = [];
    for (const m of sorted) { if (acc >= remaining) break; toRest.push(m); acc += manaValue(G.cpuIdx, m); }
    toRest.forEach(m => m.rested = true);
    p.manaBank = bank + acc - cost;
    const ci = G.rareDeck.pop();
    p.hand.push(ci);
    G.rareDrawnThisTurn = true;
    log(`${p.name}：マナ${cost}を消費してレア山札から1枚引いた！（残り${G.rareDeck.length}枚）`);
    return true;
  }

  function cpuPhaseSummon() {
    if (G.winner !== null) return;
    const name = cpuSummonBest();
    if (name) { renderGame(); centerToast(`CPUが「${name}」を召喚！`); setTimeout(cpuPhaseSummon, 1250); return; }
    cpuPhaseEffect();
  }

  function cpuPhaseEffect() {
    if (G.winner !== null) return;
    const msg = cpuUseOneEffect();
    if (msg) { renderGame(); centerToast(msg); setTimeout(cpuPhaseEffect, 1350); return; }
    cpuPhaseAttack();
  }

  function cpuPhaseAttack() {
    if (G.winner !== null) return;
    const queue = G.players[G.cpuIdx].field.filter(c => !c.rested && !c.sick).slice();
    setTimeout(() => cpuAttackStep(queue), 400);
  }

  function cpuAttackStep(queue) {
    if (G.winner !== null) { hideToast(); return; }
    if (!queue.length) { cpuFinish(); return; }
    const atk = queue.shift();
    if (!G.players[G.cpuIdx].field.includes(atk) || atk.rested || atk.sick) return cpuAttackStep(queue);
    const cpu = G.cpuIdx, human = opp(cpu);
    const aName = cardOf(atk).name;
    const next = () => setTimeout(() => cpuAttackStep(queue), 750);
    // ① 倒せる相手の脅威カードがあれば、そのカードを攻撃（ロケーション戦は同じ場所のみ）
    const killable = G.players[human].field
      .filter(t => sameLoc(t, atk) && battleBP(cpu, atk, t) > effBP(human, t))
      .sort((a, b) => effBP(human, b) - effBP(human, a));
    const threat = killable.find(t => effBP(human, t) >= 500);
    if (threat) {
      centerToast(attackToastNode("CPU", atk, threat));
      setTimeout(() => attackCard(atk, threat, next), 1100);
      return;
    }
    // ② 校舎への攻撃（DP0は校舎に効かない／無謀な特攻は避ける）
    if (effDP(cpu, atk) <= 0) return cpuAttackStep(queue);
    const blockers = G.players[human].field.filter(c => !c.rested && sameLoc(c, atk));
    const maxBlk = blockers.reduce((m, c) => Math.max(m, effBP(human, c)), 0);
    const ok = isUnblockable(atk) || blockers.length === 0 || effBP(cpu, atk) >= maxBlk;
    if (!ok) return cpuAttackStep(queue);
    centerToast(attackToastNode("CPU", atk, null));
    setTimeout(() => directAttack(atk, next), 1100);
  }

  function cpuFinish() {
    if (G.winner !== null) { hideToast(); return; }
    centerToast("CPUがターンを終了");
    setTimeout(() => { hideToast(); cpuEndTurn(); }, 950);
  }

  function cpuEndTurn() {
    if (G.winner !== null) return;
    log("CPU：ターン終了");
    endTurn();
  }

  // --- CPUの各行動（実行して、行ったカード名／メッセージを返す。無ければnull） ---
  function cpuPlaceMana() {
    if (G.manaPlaced) return null;
    const p = G.players[G.cpuIdx];
    if (p.hand.length < 2) return null; // 最低1枚は手札に残す
    const keepVal = ci => { const c = cardOf(ci); return c.bp + (c.effect ? 3000 : 0) + (c.rare ? 6000 : 0); };
    const cand = p.hand.slice().sort((a, b) =>
      keepVal(a) - keepVal(b) || manaValue(G.cpuIdx, b) - manaValue(G.cpuIdx, a))[0];
    moveCard(p.hand, p.mana, cand);
    G.manaPlaced = true;
    const nm = cardOf(cand).name;
    log(`${p.name}：「${nm}」をマナに置いた（★${manaValue(G.cpuIdx, cand)}）`);
    return nm;
  }

  function cpuSummonBest() {
    const p = G.players[G.cpuIdx];
    const bank = p.manaBank || 0;
    const activeMana = p.mana.filter(m => !m.rested);
    const availActive = activeMana.reduce((s, m) => s + manaValue(G.cpuIdx, m), 0);
    const avail = bank + availActive;
    const affordable = p.hand.filter(h => {
      const c = cardOf(h);
      return c.cost <= avail && (c.bp > 0 || c.dp > 0 || c.effect);
    });
    if (!affordable.length) return null;
    const sval = ci => { const c = cardOf(ci); return c.bp + (c.effect ? 600 : 0) + c.dp * 300; };
    affordable.sort((a, b) => sval(b) - sval(a));
    const pick = affordable[0];
    const cost = cardOf(pick).cost;
    const remaining = Math.max(0, cost - bank);
    const sorted = activeMana.slice().sort((a, b) => manaValue(G.cpuIdx, a) - manaValue(G.cpuIdx, b));
    let acc = 0; const toRest = [];
    for (const m of sorted) { if (acc >= remaining) break; toRest.push(m); acc += manaValue(G.cpuIdx, m); }
    toRest.forEach(m => m.rested = true);
    p.manaBank = bank + acc - cost; // 使い残しは残高に持ち越す
    moveCard(p.hand, p.field, pick);
    if (!ONE_TURN_ONLY.has(pick.cid)) pick.sick = true; // 召喚酔い（1ターン限定カードは酔わない）
    if (G.locations) pick.loc = cpuChooseLocation(G.cpuIdx);
    const nm = cardOf(pick).name;
    log(`${p.name}：「${nm}」を校庭に出した！${G.locations ? `（${LOCATIONS[pick.loc].name}）` : ""}`);
    return nm;
  }

  // ロケーション戦：CPUは自分のカードが一番少ない場所を選んで戦力を分散させる
  function cpuChooseLocation(idx) {
    const counts = LOCATIONS.map(loc => G.players[idx].field.filter(c => c.loc === loc.id).length);
    const min = Math.min(...counts);
    const candidates = LOCATIONS.filter((loc, i) => counts[i] === min).map(loc => loc.id);
    return candidates[Math.floor(Math.random() * candidates.length)];
  }

  // CPUの起動効果を1つだけ発動（宮野・ドロー系・温田さん・台風）
  function cpuUseOneEffect() {
    const cpu = G.cpuIdx, human = opp(cpu);
    const p = G.players[cpu];
    for (const ci of p.field.filter(c => !c.rested && !c.sick)) {
      if (ci.cid === "miyano") {
        const cand = G.players[human].mana.filter(m => !REVENGE.has(m.cid)); // 道連れ持ちは避ける
        if (cand.length) {
          ci.rested = true;
          const t = cand.sort((a, b) => manaValue(human, b) - manaValue(human, a))[0];
          log(`✨CPUの「${cardOf(ci).name}」効果：相手の校舎「${cardOf(t).name}」を破壊`);
          destroyCard(human, t, "宮野さんの効果");
          return `CPUの「${cardOf(ci).name}」が校舎のカードを破壊！`;
        }
      } else if ((ci.cid === "printgun" || ci.cid === "kochosensei") && p.hand.length < 4 && p.deck.length) {
        ci.rested = true;
        p.hand.push(p.deck.pop());
        log(`✨CPUの「${cardOf(ci).name}」効果：山札から1枚引いた`);
        return `CPUの「${cardOf(ci).name}」が1枚ドロー`;
      } else if (ci.cid === "onda" && p.field.some(x => x.cid === "takahashi")) {
        applyOnda(ci);
        return `CPUの温田さん：高橋くんがイメチェン！！`;
      } else if (ci.cid === "taifu") {
        // 手札の弱い生徒をマナに変えて加速（手札は最低1枚残す）
        const keepVal = h => { const c = cardOf(h); return c.bp + (c.effect ? 3000 : 0) + (c.rare ? 6000 : 0); };
        const students = p.hand.filter(h => cardOf(h).kind === "student");
        if (students.length && p.hand.length >= 2) {
          ci.rested = true;
          const t = students.sort((a, b) => keepVal(a) - keepVal(b))[0];
          moveCard(p.hand, p.mana, t);
          log(`✨CPUの「${cardOf(ci).name}」効果：「${cardOf(t).name}」を校舎に出した`);
          return `CPUの台風：手札の生徒を校舎へ！`;
        }
      }
    }
    return null;
  }

  // ============================================
  //  オンライン対戦（インターネット越し・WebRTC）
  // ============================================
  // 規約：ホスト＝players[0]・常に先攻／ゲスト＝players[1]
  let _pendingSubMode = null; // ホストが選んだ 'draft' | 'random'
  let _lastRoomCode = "";
  let _awaitingAck = false;   // ゲスト側：送信済みで次のスナップショットを待っている間、多重送信を防ぐ

  // ゲスト側：意図をホストへ送信し、次のスナップショットが届くまで操作をロックする
  function sendIntent(payload) {
    payload.type = "intent";
    _awaitingAck = true;
    Net.send(payload);
  }

  function startOnlineHost(subMode) {
    _pendingSubMode = subMode;
    App.showScreen("online-host");
    const codeEl = document.getElementById("online-host-code");
    const statusEl = document.getElementById("online-host-status");
    codeEl.textContent = "------";
    statusEl.textContent = "ルームを作成中…";
    statusEl.className = "online-status-line";
    Net.setHandlers({ onMessage: handleNetMessage, onStatusChange: handleHostStatus });
    Net.hostGame((code) => {
      _lastRoomCode = code;
      codeEl.textContent = code;
      statusEl.textContent = "接続を待っています…";
    });
  }

  function handleHostStatus(status, detail) {
    const el = document.getElementById("online-host-status");
    if (status === "connecting" && el) { el.textContent = "接続中…"; el.className = "online-status-line"; }
    else if (status === "connected") {
      if (el) { el.textContent = "接続完了！対戦を開始します…"; el.className = "online-status-line ok"; }
      setTimeout(() => {
        if (_pendingSubMode === "draft") startDraft(false, { online: true, myIdx: 0, role: "host" });
        else startRandomOnlineHost();
      }, 400);
    } else if (status === "disconnected") {
      if (G && G.online) showOnlineDisconnected();
    } else if (status === "error" && el) {
      el.textContent = "エラー：" + (detail || "接続できませんでした");
      el.className = "online-status-line err";
    }
  }

  function startRandomOnlineHost() {
    const pool = buildPool();
    if (!pool) return;
    const half = Math.floor(pool.length / 2);
    initMatch(pool.slice(0, half), pool.slice(half, half * 2), false, { online: true, myIdx: 0, role: "host" });
  }

  function joinOnlineRoom() {
    const input = document.getElementById("online-join-input");
    const code = input.value.trim();
    if (!code) return;
    const statusEl = document.getElementById("online-join-status");
    statusEl.textContent = "接続中…";
    statusEl.className = "online-status-line";
    Net.setHandlers({ onMessage: handleNetMessage, onStatusChange: handleGuestStatus });
    Net.joinGame(code, (ok, err) => {
      if (!ok && statusEl) { statusEl.textContent = "接続に失敗しました：" + (err || ""); statusEl.className = "online-status-line err"; }
    });
  }

  function handleGuestStatus(status, detail) {
    const el = document.getElementById("online-join-status");
    if (status === "connected") {
      if (el) { el.textContent = "接続完了！ホストの準備を待っています…"; el.className = "online-status-line ok"; }
      // ホストが先に対戦を始めていた場合に備えて、今の状態を要求しておく
      Net.send({ type: "requestState" });
    }
    else if (status === "disconnected") { if (G && G.online) showOnlineDisconnected(); }
    else if (status === "error" && el) { el.textContent = "エラー：" + (detail || "接続できませんでした"); el.className = "online-status-line err"; }
  }

  function copyRoomCode() {
    if (!_lastRoomCode || !navigator.clipboard) return;
    navigator.clipboard.writeText(_lastRoomCode).catch(() => {});
  }

  function cancelOnline() {
    Net.disconnect();
    G = null;
  }

  function showOnlineDisconnected() {
    hideToast();
    App.modal("接続が切れました", "相手との接続が切断されました。メニューに戻ります。", [
      { label: "メニューに戻る", cls: "btn-gold", onClick: () => { Net.disconnect(); G = null; App.showScreen("menu"); } }
    ]);
  }

  // ---------- スナップショット（ホストが作りゲストへ送る、相手の手札・両者の山札・レア山札は伏せる） ----------
  function buildSnapshot() {
    const guestIdx = 1;
    const redactPlayer = (p, idx) => ({
      name: p.name, life: p.life,
      deck: { length: p.deck.length },
      hand: idx === guestIdx ? p.hand : { length: p.hand.length },
      mana: p.mana, field: p.field, home: p.home,
      manaBank: p.manaBank || 0
    });
    return {
      type: "snapshot",
      turnNo: G.turnNo, active: G.active, manaPlaced: G.manaPlaced, winner: G.winner,
      rareDrawnThisTurn: !!G.rareDrawnThisTurn,
      actEffectUsedThisTurn: !!G.actEffectUsedThisTurn,
      rule: G.rule,
      rareDeck: { length: G.rareDeck.length },
      log: G.log.slice(0, 8),
      players: [redactPlayer(G.players[0], 0), redactPlayer(G.players[1], 1)]
    };
  }

  function broadcastSnapshot() { Net.send(buildSnapshot()); }

  // ゲスト側：受け取ったスナップショットで手元の疑似Gを作り直す
  function applySnapshot(snap) {
    _awaitingAck = false;
    if (!G || G.mode !== "game") {
      G = {
        mode: "game", online: true, myIdx: 1, role: "guest", vsCPU: false, cpuIdx: -1,
        players: [
          { name: "", life: 10, deck: { length: 0 }, hand: [], mana: [], field: [], home: [], manaBank: 0 },
          { name: "", life: 10, deck: { length: 0 }, hand: [], mana: [], field: [], home: [], manaBank: 0 }
        ],
        rareDeck: { length: 0 }, rule: null, active: 0, turnNo: 0, manaPlaced: false, log: [], winner: null
      };
      App.showScreen("game");
    }
    G.turnNo = snap.turnNo; G.active = snap.active; G.manaPlaced = snap.manaPlaced; G.winner = snap.winner;
    G.rareDrawnThisTurn = !!snap.rareDrawnThisTurn;
    G.actEffectUsedThisTurn = !!snap.actEffectUsedThisTurn;
    G.rule = snap.rule;
    G.rareDeck = { length: snap.rareDeck.length };
    G.log = snap.log;
    snap.players.forEach((sp, i) => {
      const p = G.players[i];
      p.name = sp.name; p.life = sp.life; p.manaBank = sp.manaBank;
      p.deck = { length: sp.deck.length };
      p.hand = Array.isArray(sp.hand) ? sp.hand : { length: sp.hand.length };
      p.mana = sp.mana; p.field = sp.field; p.home = sp.home;
    });
    if (G.winner !== null) renderVictory(); else renderGame();
  }

  // ホスト側：ドラフトの状態は秘密情報が無いので、そのまま丸ごと送る
  function broadcastDraftState(lastPicker, lastPick) {
    Net.send({ type: "draftState", pool: G.pool, picks: G.picks, picker: G.picker,
      deckTarget: G.deckTarget, lastPicker, lastPick });
  }
  function applyDraftState(msg) {
    _awaitingAck = false;
    if (!G || G.mode !== "draft") {
      G = { mode: "draft", online: true, myIdx: 1, role: "guest", vsCPU: false, cpuIdx: 1,
        pool: [], picks: [[], []], picker: 0, deckTarget: 0 };
      App.showScreen("game");
    }
    G.pool = msg.pool; G.picks = msg.picks; G.picker = msg.picker; G.deckTarget = msg.deckTarget;
    renderDraft();
    // 相手（対戦相手）が選んだカードをポップアップ表示（自分の選択の反射は除く）
    if (msg.lastPick != null && msg.lastPicker !== viewIdx()) showDraftPickToast(msg.lastPicker, msg.lastPick);
  }

  // ホスト側：ゲストが送ってきたuidから実インスタンスを解決
  function findByUid(uid) {
    for (const p of G.players) {
      for (const zoneArr of [p.hand, p.mana, p.field, p.home]) {
        if (Array.isArray(zoneArr)) {
          const f = zoneArr.find(ci => ci.uid === uid);
          if (f) return f;
        }
      }
    }
    if (Array.isArray(G.rareDeck)) return G.rareDeck.find(ci => ci.uid === uid) || null;
    return null;
  }

  // ---------- メッセージ振り分け ----------
  // 注意：ゲストは対戦開始前（G=null）に最初のスナップショットを受け取るため、
  // 役割の判定はGではなくNet側で行う
  function handleNetMessage(msg) {
    if (Net.isHost()) handleHostMessage(msg);
    else handleGuestMessage(msg);
  }

  function handleGuestMessage(msg) {
    if (msg.type === "snapshot") return applySnapshot(msg);
    if (msg.type === "draftState") return applyDraftState(msg);
    if (msg.type === "reveal") return showPrivateReveal(msg);
    if (msg.type === "blockChoiceRequest") return handleBlockChoiceRequest(msg);
    if (msg.type === "kagiChoiceRequest") return handleKagiChoiceRequest(msg);
  }

  // ゲスト側：ホストから届いた「自分だけに見せる」専用メッセージを表示する
  function showPrivateReveal(msg) {
    if (msg.kind === "rareDraw") showRareReveal(msg.card);
    else if (msg.kind === "kurihara") showHandRevealModal(msg.targetName, msg.cards);
  }

  function handleHostMessage(msg) {
    if (msg.type === "intent") return handleGuestIntent(msg);
    if (msg.type === "blockChoice") return handleBlockChoiceResponse(msg);
    if (msg.type === "kagiChoice") return handleKagiChoiceResponse(msg);
    if (msg.type === "requestState") {
      // ゲストからの「今の状態をください」要求（接続直後の取りこぼし防止）
      if (G && G.online && G.mode === "draft") broadcastDraftState();
      else if (G && G.online && G.mode === "game") broadcastSnapshot();
      return;
    }
  }

  // ホスト側：ゲストから届いた「送信するだけ」の意図をuidから解決して、既存の関数へそのまま適用する
  function handleGuestIntent(msg) {
    switch (msg.action) {
      case "draftPick": return draftPick(msg.idx);
      case "dropToMana": return dropToMana(findByUid(msg.uid));
      case "summon": return doSummon(findByUid(msg.cardUid), msg.manaUids.map(findByUid), msg.loc);
      case "rareDraw": return applyRareDraw(msg.manaUids.map(findByUid));
      case "actEffect": return handleGuestActEffect(msg);
      case "directAttack": return directAttack(findByUid(msg.uid));
      case "attackCard": return attackCard(findByUid(msg.atkUid), findByUid(msg.targetUid));
      case "endTurn": return endTurn();
    }
  }

  function handleGuestActEffect(msg) {
    if (blackoutBlocked()) return; // 停電中：通常はゲスト側で事前にブロックされるが念のため
    const ci = findByUid(msg.uid);
    if (!ci) return;
    if (G.rule && G.rule.id === "blackout") G.actEffectUsedThisTurn = true;
    switch (msg.sub) {
      case "draw": return applyDraw(ci);
      case "miyano": return applyMiyano(ci, findByUid(msg.targetUid));
      case "taifu": return applyTaifu(ci, findByUid(msg.targetUid));
      case "hakushu": return applyHakushu(ci, findByUid(msg.targetUid));
      case "kurihara": return applyKurihara(ci);
      case "jijitsu": return applyJijitsu(ci);
      case "onda": return applyOnda(ci);
      case "hinan": return applyHinan(ci, findByUid(msg.targetUid));
      case "daisouji": return applyDaisouji(ci, findByUid(msg.targetUid));
      case "kurasugae": return applyKurasugae(ci);
    }
  }

  return { startDraft, startRandom, startCPU, startDraftCPU, startLocationCPU,
    startOnlineHost, joinOnlineRoom, copyRoomCode, cancelOnline };
})();
