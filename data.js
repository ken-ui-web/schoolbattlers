// ============================================
// スクールバトラーズ - 初期カードデータ
// カードの追加は「過去のカード」フォルダに画像を入れて反映します
// rare: true …ドラフト対象外、共用「レア山札」になる
// token: true …進化などの効果でのみ場に出る特別カード（ドラフト・デッキ・レア山札の対象外）
// kind: "student"（生徒）/"teacher"（先生）/"object"（物・その他）
//       ドラフト画面では「人物」／「設備・出来事」（effectの有無でさらに分ける）に表示
// female: true …「女の子」カード（命の前髪の対象など）
// 特殊効果のロジックは game.js の効果エンジンでカードidごとに実装
// ============================================
const SEED_DATA_VERSION = 11;

const SEED_CARDS = [
  // ---------- コスト1 ----------
  { id: "okada", name: "意地でもカッパ着ない猛者 岡田", cost: 1, stars: 1, bp: 700, dp: 0, kind: "student", effect: "", image: "cards/okada.jpg" },
  { id: "kagi", name: "結局、カバンの底にある鍵", cost: 1, stars: 1, bp: 300, dp: 0, kind: "object", effect: "自分のターンになった時、相手陣営のカード１枚をレスト状態にできる", image: "cards/kagi.jpg" },
  { id: "onaka", name: "２時間目に鳴るお腹", cost: 1, stars: 1, bp: 300, dp: 0, kind: "object", effect: "", image: "cards/onaka.jpg" },
  { id: "takaoka", name: "いつもねり消しをねっている 高岡くん", cost: 1, stars: 1, bp: 400, dp: 1, kind: "student", effect: "", image: "cards/takaoka.jpg" },
  { id: "gonda", name: "どう考えてもソプラノではない権田くん", cost: 1, stars: 1, bp: 600, dp: 1, kind: "student", effect: "", image: "cards/gonda.jpg" },
  { id: "haizendai", name: "どこかしら壊れている配膳台", cost: 1, stars: 1, bp: 300, dp: 0, kind: "object", effect: "", image: "cards/haizendai.jpg" },
  { id: "sasaki", name: "やたら日程に詳しい 佐々木さん", cost: 1, stars: 2, bp: 200, dp: 0, kind: "student", female: true, effect: "", image: "cards/sasaki.jpg" },
  { id: "takahashi", name: "休んでゲームしまくってる 高橋くん", cost: 1, stars: 1, bp: 100, dp: 0, kind: "student", effect: "", image: "cards/takahashi.jpg" },
  { id: "taiikukan", name: "体育館", cost: 1, stars: 1, bp: 300, dp: 0, kind: "object", effect: "", image: "cards/taiikukan.jpg" },
  { id: "jijitsu", name: "信じがたい事実", cost: 1, stars: 1, bp: 100, dp: 0, kind: "object", effect: "このカードをレストしたターン、生徒カードのBP−500", image: "cards/jijitsu.jpg" },
  { id: "takahashi2", name: "イメチェンした 高橋くん", cost: 1, stars: 1, bp: 2200, dp: 2, kind: "student", token: true, effect: "「1年に1度だけ見かけるSCの温田さん」の効果で「休んでゲームしまくってる 高橋くん」から変身して場に出る（デッキには入らない）", image: "cards/takahashi2.jpg" },
  { id: "sakura", name: "入学式前に散る桜", cost: 1, stars: 1, bp: 300, dp: 0, kind: "object", effect: "", image: "cards/sakura.jpg" },
  { id: "hanbirakinome", name: "半開きの目", cost: 1, stars: 1, bp: 300, dp: 0, kind: "object", effect: "", image: "cards/hanbirakinome.jpg" },
  { id: "sugiyama", name: "塾行ってないのに学年トップの杉山さん", cost: 1, stars: 1, bp: 300, dp: 1, kind: "student", female: true, effect: "", image: "cards/sugiyama.jpg" },
  { id: "kobayashi", name: "常に踊っている陽気な小林さん", cost: 1, stars: 1, bp: 600, dp: 1, kind: "student", female: true, effect: "", image: "cards/kobayashi.jpg" },
  { id: "shashinshu", name: "歴代校長の写真集", cost: 1, stars: 1, bp: 300, dp: 0, kind: "object", effect: "", image: "cards/shashinshu.jpg" },
  { id: "suiso", name: "水槽", cost: 1, stars: 1, bp: 100, dp: 0, kind: "object", effect: "", image: "cards/suiso.jpg" },
  { id: "endo-suiei", name: "水泳帽がチクチクしてしまう遠藤くん", cost: 1, stars: 1, bp: 300, dp: 1, kind: "student", effect: "", image: "cards/endo-suiei.jpg" },
  { id: "shibasaki", name: "白衣が似合い過ぎる理科の柴崎", cost: 1, stars: 1, bp: 600, dp: 1, kind: "teacher", effect: "", image: "cards/shibasaki.jpg" },
  { id: "trophy", name: "箱が行方不明のトロフィー", cost: 1, stars: 1, bp: 300, dp: 0, kind: "object", effect: "", image: "cards/trophy.jpg" },
  { id: "endo-kokuban", name: "黒板消しのプロ 遠藤くん", cost: 1, stars: 1, bp: 500, dp: 1, kind: "student", effect: "", image: "cards/endo-kokuban.jpg" },
  { id: "keikoto", name: "片方だけ切れている蛍光灯", cost: 1, stars: 1, bp: 500, dp: 0, kind: "object", effect: "", image: "cards/keikoto.jpg" },
  { id: "sharp", name: "改造したシャープペンシル", cost: 1, stars: 1, bp: 500, dp: 0, kind: "object", effect: "場に『ペン回しマスター 鈴木』がいるとき、マナ+2", image: "cards/sharp.jpg" },
  // ---------- コスト2 ----------
  { id: "saijo", name: "必ず保健室に付き添う 西条さん", cost: 2, stars: 2, bp: 300, dp: 1, kind: "student", female: true, effect: "", image: "cards/saijo.jpg" },
  { id: "hamano", name: "なぜかいつもバレる浜野", cost: 2, stars: 1, bp: 1300, dp: 0, kind: "student", effect: "先生カードとの対戦時 BP−1000", image: "cards/hamano.jpg" },
  { id: "takeda", name: "変なフォームだけど足早い 武田", cost: 2, stars: 1, bp: 300, dp: 1, kind: "student", effect: "【Notブロック】このカードの攻撃はブロックされない", image: "cards/takeda.jpg" },
  { id: "printgun", name: "奥に固まりしプリント群", cost: 2, stars: 1, bp: 300, dp: 0, kind: "object", effect: "このカードをレスト状態にすることで、山札からカードを１枚引ける", image: "cards/printgun.jpg" },
  { id: "aoki", name: "座ったまま眠る最前列の青木", cost: 2, stars: 2, bp: 0, dp: 0, kind: "student", effect: "", image: "cards/aoki.jpg" },
  { id: "kurihara", name: "たぶん見えてない栗原くん", cost: 2, stars: 1, bp: 800, dp: 0, kind: "student", effect: "このカードをレスト状態にすることで、相手の手札をすべて見ることができる", image: "cards/kurihara.jpg" },
  { id: "gasshoubu", name: "放課後の合唱部", cost: 2, stars: 1, bp: 400, dp: 1, kind: "object", effect: "自陣の女の子カード1人につきBP+200", image: "cards/gasshoubu.jpg" },
  { id: "daisouji", name: "大掃除の号令", cost: 2, stars: 1, bp: 200, dp: 0, kind: "object", effect: "このカードをレスト状態にすることで、自陣の物カードの数×200、相手カード1枚のBPを下げる（このターン）", image: "cards/daisouji.jpg" },
  // ---------- コスト3 ----------
  { id: "yamada", name: "ノリ分かってない山田くん", cost: 3, stars: 1, bp: 800, dp: 2, kind: "student", effect: "", image: "cards/yamada.jpg" },
  { id: "miyano", name: "すぐチクる 宮野さん", cost: 3, stars: 1, bp: 300, dp: 0, kind: "student", female: true, effect: "このカードをレスト状態にすることで、相手陣営の校舎にあるカードを１枚破壊できる", image: "cards/miyano.jpg" },
  { id: "taifu", name: "それる台風", cost: 3, stars: 1, bp: 300, dp: 0, kind: "object", effect: "このカードをレスト状態にすることで、手札にある生徒カードを１枚校舎に出せる", image: "cards/taifu.jpg" },
  { id: "tanaka", name: "ギリギリで登校してくる勇者 田中", cost: 3, stars: 2, bp: 700, dp: 1, kind: "student", effect: "", image: "cards/tanaka.jpg" },
  { id: "takagi", name: "見分けつかない双子 高木", cost: 3, stars: 1, bp: 1200, dp: 2, kind: "student", effect: "", image: "cards/takagi.jpg" },
  { id: "yukisensei", name: "誰もが見惚れる 結城先生", cost: 3, stars: 2, bp: 1300, dp: 1, kind: "teacher", effect: "", image: "cards/yukisensei.jpg" },
  { id: "kochosensei", name: "校長先生", cost: 3, stars: 2, bp: 500, dp: 4, kind: "teacher", effect: "このカードをレスト状態にすることで、山札から１枚カードを引ける", image: "cards/kochosensei.jpg" },
  { id: "mogi", name: "浮きヘルの茂木", cost: 3, stars: 1, bp: 700, dp: 2, kind: "student", effect: "ブロックに成功したとき、アクティブ状態に戻る", image: "cards/mogi.jpg" },
  { id: "onda", name: "1年に1度だけ見かけるSCの温田さん", cost: 3, stars: 1, bp: 900, dp: 1, kind: "teacher", effect: "このカードをレスト状態にすることで、自分の校庭の「休んでゲームしまくってる 高橋くん」を「イメチェンした 高橋くん」に変える", image: "cards/onda.jpg" },
  { id: "hakushu", name: "広がらない拍手", cost: 3, stars: 1, bp: 700, dp: 0, kind: "object", effect: "このカードをレスト状態にすることで、選択したカードのBPを700下げる（このターン）", image: "cards/hakushu.jpg" },
  { id: "kaigi", name: "長引く職員会議", cost: 3, stars: 1, bp: 300, dp: 0, kind: "object", effect: "自分のターン開始時、自陣に先生カードが2人以上いるなら山札から1枚引く", image: "cards/kaigi.jpg" },
  // ---------- コスト4 ----------
  { id: "maegami", name: "命の前髪", cost: 4, stars: 1, bp: 500, dp: 0, kind: "object", effect: "自陣の女の子は BP+500 DP+1", image: "cards/maegami.jpg", rare: true },
  { id: "shindo", name: "ソプラノのエース 神道さん", cost: 4, stars: 1, bp: 2000, dp: 2, kind: "student", female: true, effect: "", image: "cards/shindo.jpg", rare: true },
  { id: "suzuki", name: "ペン回しマスター 鈴木", cost: 4, stars: 1, bp: 1100, dp: 1, kind: "student", effect: "場に『改造したシャープペンシル』があるとき、BP+500 DP+1", image: "cards/suzuki.jpg" },
  { id: "obata", name: "突然いなくなった 小幡先生", cost: 4, stars: 1, bp: 1900, dp: 1, kind: "teacher", effect: "校庭に出たターンから攻撃できるが、そのターンで下校する", image: "cards/obata.jpg" },
  { id: "kurasugae", name: "クラス替えの発表", cost: 4, stars: 1, bp: 100, dp: 0, kind: "object", effect: "このカードをレスト状態にすることで、自陣の生徒が4人以上いるなら自陣の生徒全員DP+1（このターン）", image: "cards/kurasugae.jpg" },
  // ---------- コスト5 ----------
  { id: "ogino", name: "アフリカ系 転校生 オギノくん", cost: 5, stars: 1, bp: 1800, dp: 3, kind: "student", effect: "", image: "cards/ogino.jpg", rare: true },
  { id: "ochiai", name: "デジタル系男子 落合先輩", cost: 5, stars: 2, bp: 1700, dp: 2, kind: "student", effect: "", image: "cards/ochiai.jpg", rare: true },
  { id: "yoshizawa", name: "学校１怖い体育教師 吉澤", cost: 5, stars: 1, bp: 2000, dp: 2, kind: "teacher", effect: "", image: "cards/yoshizawa.jpg" },
  { id: "hinan", name: "実際そんな訳にはいかない避難訓練", cost: 5, stars: 1, bp: 100, dp: 0, kind: "object", effect: "このカードをレスト状態にすることで、校庭にあるカード１枚を持ち主の校舎へ移動する", image: "cards/hinan.jpg" },
  // ---------- コスト6以上 ----------
  { id: "tsureshon", name: "連れション", cost: 6, stars: 3, bp: 100, dp: 0, kind: "object", effect: "このカードが破壊されるとき、相手陣営のカードを１枚破壊する", image: "cards/tsureshon.jpg", rare: true },
  { id: "kocho", name: "ブチ切れの校長先生", cost: 7, stars: 2, bp: 2500, dp: 5, kind: "teacher", effect: "", image: "cards/kocho.jpg", rare: true }
];
