// ============================================
// スクールバトラーズ - ルール説明（アニメーションチュートリアル）
// 実際のカードを動かしながら、ゲームの流れをシーンごとに説明する
// ============================================
const Tutorial = (() => {
  let idx = 0;
  let timers = [];

  function clearTimers() { timers.forEach(t => clearTimeout(t)); timers = []; }
  function after(ms, fn) { timers.push(setTimeout(fn, ms)); }

  // ---------- 部品 ----------
  function el(cls, html) {
    const d = document.createElement("div");
    d.className = cls;
    if (html !== undefined) d.innerHTML = html;
    return d;
  }
  function card(id) {
    const c = App.cardEl(App.getCard(id));
    c.classList.add("tut-card");
    return c;
  }
  // ゾーン行（ラベル付き）
  function row(label, cls) {
    const r = el("tut-row " + (cls || ""));
    const lab = el("tut-row-label");
    lab.textContent = label;
    r.appendChild(lab);
    const body = el("tut-row-body");
    r.appendChild(body);
    r.body = body;
    return r;
  }
  // 校舎（ライフ表示付き）
  function school(name, life) {
    const s = el("tut-school");
    s.innerHTML = `<span class="ts-ico">🏫</span><span class="ts-name">${name}</span><span class="ts-life">${"❤".repeat(life)}<b> ${life}/10</b></span>`;
    s.setLife = (n) => {
      s.querySelector(".ts-life").innerHTML = `${"❤".repeat(Math.max(0, n))}${"🖤".repeat(10 - Math.max(0, n))}<b> ${Math.max(0, n)}/10</b>`;
    };
    return s;
  }
  // カードの上に一瞬出るバッジ（💤 / -2 / ★+1 など）
  function popBadge(target, text, cls) {
    const b = el("tut-badge " + (cls || ""));
    b.textContent = text;
    target.style.position = "relative";
    target.appendChild(b);
  }
  // カードを別の行へ移動（ポップ演出付き）
  function moveTo(cardEl, rowEl) {
    cardEl.remove();
    cardEl.classList.remove("tut-pop");
    rowEl.body.appendChild(cardEl);
    void cardEl.offsetWidth;
    cardEl.classList.add("tut-pop");
  }

  // ---------- シーン定義 ----------
  const SCENES = [
    {
      title: "① ゲームの目的",
      caption: "相手の校舎ライフ（10）を先に <b>0</b> にしたほうが勝ち！",
      run(stage) {
        const enemy = school("あいての学校", 10);
        const mine = school("じぶんの学校", 10);
        const vs = el("tut-vs", "VS");
        stage.appendChild(enemy);
        stage.appendChild(vs);
        stage.appendChild(mine);
        let life = 10;
        const tick = () => {
          life -= 2;
          enemy.setLife(life);
          enemy.classList.remove("tut-shake"); void enemy.offsetWidth; enemy.classList.add("tut-shake");
          if (life > 0) after(650, tick);
          else {
            const win = el("tut-win", "🏆 勝利！");
            stage.appendChild(win);
          }
        };
        after(900, tick);
      }
    },
    {
      title: "② マナをためる",
      caption: "手札から <b>1ターンに1枚</b> だけ校舎（マナ）に置ける。置いたカードは <b>★の数だけマナ</b> を生む。",
      run(stage) {
        const mana = row("校舎（マナ）", "tut-mana");
        const hand = row("手札", "tut-hand");
        stage.appendChild(mana);
        stage.appendChild(hand);
        const c1 = card("taiikukan"), c2 = card("okada"), c3 = card("yamada");
        hand.body.appendChild(c1); hand.body.appendChild(c2); hand.body.appendChild(c3);
        after(1000, () => {
          moveTo(c1, mana);
          popBadge(c1, "★1 マナ+1", "tut-badge-gold");
        });
      }
    },
    {
      title: "③ カードを召喚する",
      caption: "マナを<b>レスト</b>（横向き）してコストを支払い、校庭に出す。出したターンは<b>攻撃できない</b>（💤召喚酔い。ブロックはできる）。",
      run(stage) {
        const field = row("校庭（戦闘エリア）", "tut-field");
        const mana = row("校舎（マナ）", "tut-mana");
        const hand = row("手札", "tut-hand");
        stage.appendChild(field);
        stage.appendChild(mana);
        stage.appendChild(hand);
        const m1 = card("taiikukan");
        mana.body.appendChild(m1);
        const c1 = card("okada");
        hand.body.appendChild(c1);
        after(900, () => {
          m1.classList.add("rested");
          popBadge(m1, "コスト1を支払う", "tut-badge-blue");
        });
        after(1800, () => {
          moveTo(c1, field);
          popBadge(c1, "💤 召喚酔い", "tut-badge-sick");
        });
      }
    },
    {
      title: "④ 校舎へ攻撃！",
      caption: "校庭のカードを<b>レスト</b>して攻撃。ブロックされなければ、<b>DPの分だけ</b>相手の校舎にダメージ！",
      run(stage) {
        const enemy = school("あいての学校", 10);
        const field = row("じぶんの校庭", "tut-field");
        stage.appendChild(enemy);
        stage.appendChild(field);
        const atk = card("yamada"); // DP2
        field.body.appendChild(atk);
        after(1000, () => {
          atk.classList.add("tut-attack");
        });
        after(1700, () => {
          atk.classList.remove("tut-attack");
          atk.classList.add("rested");
          enemy.setLife(8);
          enemy.classList.add("tut-shake");
          popBadge(enemy, "-2", "tut-badge-dmg");
        });
      }
    },
    {
      title: "⑤ ブロックで守る",
      caption: "攻撃されたら、<b>アクティブなカード</b>でブロックできる。<b>BPが高いほうが勝ち</b>、負けたカードは下校（自宅へ）。",
      run(stage) {
        const eField = row("あいての校庭", "tut-field");
        const myField = row("じぶんの校庭", "tut-field");
        stage.appendChild(eField);
        stage.appendChild(myField);
        const atk = card("takagi");  // BP1200
        const blk = card("gonda");   // BP600
        myField.body.appendChild(atk);
        eField.body.appendChild(blk);
        after(900, () => {
          atk.classList.add("tut-attack");
          popBadge(atk, "BP1200", "tut-badge-gold");
        });
        after(1600, () => {
          blk.classList.add("tut-attack-down");
          popBadge(blk, "BP600 ブロック！", "tut-badge-blue");
        });
        after(2600, () => {
          atk.classList.remove("tut-attack");
          blk.classList.add("tut-out");
          popBadge(blk, "まけた…下校", "tut-badge-dmg");
        });
      }
    },
    {
      title: "⑥ 特殊効果を使う",
      caption: "✨マークのカードは<b>特殊効果</b>を持つ。校庭のカードを<b>タップ</b>して発動（レストして使う）。",
      run(stage) {
        const eMana = row("あいての校舎（マナ）", "tut-mana");
        const myField = row("じぶんの校庭", "tut-field");
        stage.appendChild(eMana);
        stage.appendChild(myField);
        const target = card("taiikukan");
        eMana.body.appendChild(target);
        const fx = card("miyano"); // 相手校舎カード破壊
        myField.body.appendChild(fx);
        after(1000, () => {
          fx.classList.add("rested");
          popBadge(fx, "✨ 効果発動！", "tut-badge-gold");
        });
        after(1900, () => {
          target.classList.add("tut-out");
          popBadge(target, "破壊！", "tut-badge-dmg");
        });
      }
    },
    {
      title: "⑦ 転校生を迎える（レア山札）",
      caption: "自分のターンに<b>マナを4</b>払うと、共用の<b>レア山札</b>から1枚引ける。何が出るかはランダム。強力なレアカードを仲間にしよう！",
      run(stage) {
        const pileWrap = el("tut-rare-wrap");
        const pile = el("tut-rare-pile");
        pileWrap.appendChild(pile);
        const lbl = el("tut-rare-label", "レア山札");
        pileWrap.appendChild(lbl);
        stage.appendChild(pileWrap);
        after(900, () => {
          popBadge(pileWrap, "マナ4を支払う", "tut-badge-blue");
        });
        after(1800, () => {
          const rare = card("shindo");
          rare.classList.add("card-rare", "tut-pop");
          const slot = el("tut-rare-reveal");
          slot.appendChild(rare);
          stage.appendChild(slot);
          popBadge(slot, "🌟 レアカード獲得！", "tut-badge-gold");
        });
      }
    },
    {
      title: "⑧ さあ、対戦！",
      caption: "毎ターンの流れ：<b>①1枚ドロー → ②マナを置く → ③召喚・効果・攻撃（順番は自由）→ ④ターン終了</b>。<br>それでは、学校の存続をかけて勝負！",
      run(stage) {
        const list = el("tut-summary", `
          <div>✅ マナは1ターン1枚。余ったマナはそのターン中もちこせる</div>
          <div>✅ 出したターンは攻撃できない（ブロックはOK）</div>
          <div>✅ BPが高いほうが戦闘に勝つ／DPが校舎へのダメージ</div>
          <div>✅ 山札がなくなっても負けにならない</div>`);
        stage.appendChild(list);
        const btn = document.createElement("button");
        btn.className = "btn btn-gold btn-big tut-start-btn";
        btn.textContent = "⚔ 対戦をはじめる";
        btn.onclick = () => App.showScreen("mode");
        stage.appendChild(btn);
      }
    }
  ];

  // ---------- 描画 ----------
  function start() { idx = 0; render(); }

  function render() {
    clearTimers();
    const root = document.getElementById("tutorial-root");
    if (!root) return;
    root.innerHTML = "";
    const sc = SCENES[idx];

    const head = el("tut-head");
    head.innerHTML = `<span class="tut-step">${idx + 1} / ${SCENES.length}</span><span class="tut-title">${sc.title}</span>`;
    root.appendChild(head);

    const stage = el("tut-stage");
    root.appendChild(stage);

    const caption = el("tut-caption", sc.caption);
    root.appendChild(caption);

    const ctrl = el("tut-controls");
    const prev = document.createElement("button");
    prev.className = "btn btn-ghost";
    prev.textContent = "← 前へ";
    prev.disabled = idx === 0;
    prev.onclick = () => { if (idx > 0) { idx--; render(); } };
    const replay = document.createElement("button");
    replay.className = "btn btn-ghost";
    replay.textContent = "↻ もう一度";
    replay.onclick = render;
    const next = document.createElement("button");
    next.className = "btn btn-gold";
    next.textContent = idx === SCENES.length - 1 ? "さいしょから" : "次へ →";
    next.onclick = () => { idx = (idx + 1) % SCENES.length; render(); };
    ctrl.appendChild(prev); ctrl.appendChild(replay); ctrl.appendChild(next);
    root.appendChild(ctrl);

    const dots = el("tut-dots");
    SCENES.forEach((_, i) => {
      const d = document.createElement("span");
      d.className = "tut-dot" + (i === idx ? " on" : "");
      d.onclick = () => { idx = i; render(); };
      dots.appendChild(d);
    });
    root.appendChild(dots);

    sc.run(stage);
  }

  return { start };
})();
