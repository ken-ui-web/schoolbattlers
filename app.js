// ============================================
// スクールバトラーズ - 共通処理・カード一覧（閲覧専用）
// ============================================
const App = (() => {
  // カードは data.js の SEED_CARDS をそのまま使用（編集機能なし）
  const cards = SEED_CARDS;

  function getCards() { return cards; }
  function getCard(id) { return cards.find(c => c.id === id); }

  // ---------- 画像の先読み（黒カード対策） ----------
  // 起動時に全カード画像をブラウザキャッシュへ。失敗しても数回リトライする。
  const imgCache = {};
  function preloadImages() {
    cards.forEach(c => {
      if (!c.image || imgCache[c.image]) return;
      const load = (attempt) => {
        const img = new Image();
        img.onload = () => { imgCache[c.image] = img; };
        img.onerror = () => { if (attempt < 4) setTimeout(() => load(attempt + 1), 250 + attempt * 250); };
        img.src = c.image;
      };
      load(0);
    });
  }

  // ---------- 画面切り替え ----------
  function showScreen(name) {
    document.querySelectorAll(".screen").forEach(s => s.classList.remove("active"));
    document.getElementById("screen-" + name).classList.add("active");
    hideHoverPreview();
    window.scrollTo(0, 0);
  }

  // ---------- カードDOM生成（全画面共通） ----------
  function cardEl(card, opts = {}) {
    const div = document.createElement("div");
    div.className = "card";
    if (opts.faceDown) {
      div.classList.add("face-down");
      return div;
    }
    if (opts.rested) div.classList.add("rested");
    if (opts.selectable) div.classList.add("selectable");
    if (card.rare || card.token) div.classList.add("card-rare"); // レア・進化カードはキラキラ
    if (opts.buffed) div.classList.add("card-buffed");     // 効果で強化中
    if (opts.debuffed) div.classList.add("card-debuffed"); // 効果で弱体化中
    if (opts.sick) {                                        // 召喚酔い
      div.classList.add("card-sick");
      const zzz = document.createElement("div");
      zzz.className = "sick-badge";
      zzz.textContent = "💤";
      div.appendChild(zzz);
    }

    // 画像があるカードは画像のみを全面表示
    if (card.image) {
      div.classList.add("card-clean");
      const img = document.createElement("div");
      img.className = "card-img";
      img.style.backgroundImage = `url("${card.image}")`;
      div.appendChild(img);
      if (opts.onClick) div.addEventListener("click", opts.onClick);
      attachHover(div, card);
      attachDrag(div, opts);
      return div;
    }

    // 画像なしカードのみ情報を描画
    const ph = document.createElement("div");
    ph.className = "card-noimg";
    ph.textContent = "🏫";
    div.appendChild(ph);

    const cost = document.createElement("div");
    cost.className = "card-cost";
    cost.textContent = card.cost;
    div.appendChild(cost);

    const stars = document.createElement("div");
    stars.className = "card-stars";
    for (let i = 0; i < Math.max(0, card.stars); i++) {
      const s = document.createElement("span");
      s.textContent = "★";
      stars.appendChild(s);
    }
    div.appendChild(stars);

    if (card.effect) {
      const em = document.createElement("div");
      em.className = "card-effect-mark";
      em.textContent = "✨";
      em.title = card.effect;
      div.appendChild(em);
    }

    const bottom = document.createElement("div");
    bottom.className = "card-bottom";
    const name = document.createElement("div");
    name.className = "card-name";
    name.textContent = card.name;
    bottom.appendChild(name);
    const stats = document.createElement("div");
    stats.className = "card-stats";
    stats.innerHTML = `<span class="bp">BP ${card.bp}</span><span class="dp">DP ${card.dp}</span>`;
    bottom.appendChild(stats);
    div.appendChild(bottom);

    if (opts.onClick) div.addEventListener("click", opts.onClick);
    attachHover(div, card);
    attachDrag(div, opts);
    return div;
  }

  // ---------- ドラッグ対応 ----------
  function attachDrag(el, opts) {
    if (!opts.draggable) return;
    el.draggable = true;
    el.addEventListener("dragstart", (e) => {
      e.dataTransfer.effectAllowed = "move";
      try { e.dataTransfer.setData("text/plain", "card"); } catch (_) { /* IE対策 */ }
      el.classList.add("dragging");
      if (opts.onDragStart) opts.onDragStart(e);
    });
    el.addEventListener("dragend", () => {
      el.classList.remove("dragging");
      if (opts.onDragEnd) opts.onDragEnd();
    });
  }

  // ---------- ホバーで拡大プレビュー ----------
  let hoverDiv = null;

  function attachHover(el, card) {
    el.addEventListener("mouseenter", (e) => showHoverPreview(card, e));
    el.addEventListener("mouseleave", hideHoverPreview);
  }

  function showHoverPreview(card, evt) {
    // タッチ端末では出さない（モーダル内・自宅エリアのカードも拡大できるように）
    if (window.matchMedia && window.matchMedia("(hover: none)").matches) return;
    hideHoverPreview();
    hoverDiv = document.createElement("div");
    hoverDiv.id = "hover-preview";
    hoverDiv.appendChild(cardEl(card));
    if (card.effect) {
      const eb = document.createElement("div");
      eb.className = "effect-box";
      eb.textContent = "✨ " + card.effect;
      hoverDiv.appendChild(eb);
    }
    hoverDiv.style.right = "16px";
    document.body.appendChild(hoverDiv);
  }

  function hideHoverPreview() {
    if (hoverDiv) { hoverDiv.remove(); hoverDiv = null; }
  }
  document.addEventListener("click", hideHoverPreview, true);

  // ---------- 汎用モーダル ----------
  function modal(title, bodyNode, buttons) {
    hideHoverPreview();
    const toast = document.getElementById("cpu-toast");
    if (toast) toast.classList.remove("show"); // モーダルとCPU行動表示の重なりを防ぐ
    const bk = document.getElementById("modal-backdrop");
    const box = document.getElementById("modal-box");
    box.innerHTML = "";
    if (title) {
      const h = document.createElement("h3");
      h.textContent = title;
      box.appendChild(h);
    }
    if (bodyNode) {
      const body = document.createElement("div");
      body.className = "modal-body";
      if (typeof bodyNode === "string") body.innerHTML = bodyNode;
      else body.appendChild(bodyNode);
      box.appendChild(body);
    }
    if (buttons && buttons.length) {
      const acts = document.createElement("div");
      acts.className = "modal-actions";
      buttons.forEach(b => {
        const btn = document.createElement("button");
        btn.className = "btn " + (b.cls || "btn-ghost");
        btn.textContent = b.label;
        btn.addEventListener("click", () => {
          if (!b.keepOpen) closeModal();
          if (b.onClick) b.onClick();
        });
        acts.appendChild(btn);
      });
      box.appendChild(acts);
    }
    bk.classList.remove("hidden");
  }

  function closeModal() {
    document.getElementById("modal-backdrop").classList.add("hidden");
  }

  // ---------- カード一覧（閲覧専用・並べ替え） ----------
  const KIND_LABEL = { student: "生徒", teacher: "先生", object: "物" };

  const FILTERS = [
    { key: "all", label: "すべて", test: () => true },
    { key: "student", label: "生徒", test: c => c.kind === "student" },
    { key: "teacher", label: "先生", test: c => c.kind === "teacher" },
    { key: "object", label: "物", test: c => c.kind === "object" },
    { key: "female", label: "女の子", test: c => c.female },
    { key: "effect", label: "特殊効果あり", test: c => !!c.effect },
    { key: "rare", label: "🌟レア", test: c => c.rare }
  ];
  const SORTS = [
    { key: "cost", label: "コスト順", cmp: (a, b) => a.cost - b.cost || b.bp - a.bp },
    { key: "bp", label: "BP順", cmp: (a, b) => b.bp - a.bp },
    { key: "dp", label: "DP順", cmp: (a, b) => b.dp - a.dp },
    { key: "star", label: "★マナ値順", cmp: (a, b) => b.stars - a.stars },
    { key: "name", label: "名前順", cmp: (a, b) => a.name.localeCompare(b.name, "ja") }
  ];
  let listFilter = "all";
  let listSort = "cost";

  function renderCardList() {
    // フィルタボタン
    const fWrap = document.getElementById("list-filters");
    fWrap.innerHTML = "";
    FILTERS.forEach(f => {
      const b = document.createElement("button");
      b.className = "chip" + (listFilter === f.key ? " active" : "");
      b.textContent = f.label;
      b.onclick = () => { listFilter = f.key; renderCardList(); };
      fWrap.appendChild(b);
    });
    // ソートボタン
    const sWrap = document.getElementById("list-sorts");
    sWrap.innerHTML = "<span class='sort-label'>並べ替え：</span>";
    SORTS.forEach(s => {
      const b = document.createElement("button");
      b.className = "chip chip-sort" + (listSort === s.key ? " active" : "");
      b.textContent = s.label;
      b.onclick = () => { listSort = s.key; renderCardList(); };
      sWrap.appendChild(b);
    });

    // カード描画
    const filter = FILTERS.find(f => f.key === listFilter);
    const sort = SORTS.find(s => s.key === listSort);
    const shown = cards.filter(filter.test).slice().sort(sort.cmp);
    document.getElementById("list-count").textContent = `${shown.length} / ${cards.length}枚`;

    const grid = document.getElementById("list-grid");
    grid.innerHTML = "";
    shown.forEach(c => {
      const cell = document.createElement("div");
      cell.className = "editor-cell";
      cell.appendChild(cardEl(c, { onClick: () => showCardDetail(c) }));
      const info = document.createElement("div");
      info.className = "list-caption";
      const badge = KIND_LABEL[c.kind] || "";
      info.innerHTML =
        `<div class="lc-name">${c.rare ? "🌟" : ""}${c.name}</div>` +
        `<div class="lc-tags">` +
          `<span class="tag tag-${c.kind}">${badge}</span>` +
          (c.female ? `<span class="tag tag-female">女の子</span>` : "") +
          (c.effect ? `<span class="tag tag-fx">✨効果</span>` : "") +
        `</div>` +
        `<div class="lc-stats">コスト${c.cost}／★${c.stars}／BP${c.bp}／DP${c.dp}</div>`;
      cell.appendChild(info);
      grid.appendChild(cell);
    });
  }

  function showCardDetail(c) {
    const div = document.createElement("div");
    div.className = "card-detail";
    div.appendChild(cardEl(c));
    const info = document.createElement("div");
    info.className = "detail-info";
    const badge = KIND_LABEL[c.kind] || "";
    info.innerHTML = `
      <b>${c.rare ? "🌟 " : ""}${c.name}</b><br>
      種別：${badge}${c.female ? "（女の子）" : ""}${c.rare ? "　【レアカード】" : ""}<br>
      コスト：${c.cost}　★マナ値：${c.stars}<br>
      BP：${c.bp}　DP：${c.dp}
      ${c.effect ? `<div class="effect-box">✨ ${c.effect}</div>` : `<div style="color:var(--text-dim);margin-top:6px;">特殊効果なし</div>`}`;
    div.appendChild(info);
    modal(null, div, [{ label: "閉じる" }]);
  }

  // 起動時に画像を先読み
  preloadImages();

  return {
    getCards, getCard, showScreen, cardEl, modal, closeModal, hideHoverPreview,
    renderCardList
  };
})();
