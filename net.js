// ============================================
// スクールバトラーズ - オンライン対戦の通信層（PeerJSの薄いラッパー）
// ゲームのドメイン知識は持たない。送受信とルーム接続だけを担当する。
// ============================================
const Net = (() => {
  const ROOM_PREFIX = "sbtl-"; // 他のPeerJS利用者とID衝突しないための名前空間
  let peer = null;
  let conn = null;
  let role = null; // "host" | "guest" | null
  let onMessage = null;
  let onStatusChange = null; // (status, detail) => void

  function makeRoomCode(len = 6) {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 紛らわしい文字は除外
    let s = "";
    for (let i = 0; i < len; i++) s += chars[Math.floor(Math.random() * chars.length)];
    return s;
  }

  function setHandlers({ onMessage: m, onStatusChange: s }) {
    onMessage = m || null;
    onStatusChange = s || null;
  }

  function notify(status, detail) { if (onStatusChange) onStatusChange(status, detail); }

  function wireConnection(c) {
    conn = c;
    conn.on("open", () => notify("connected"));
    conn.on("data", (data) => { if (onMessage) onMessage(data); });
    conn.on("close", () => { notify("disconnected"); conn = null; });
    conn.on("error", (err) => notify("error", err && err.message));
  }

  // ホスト：ルームを作り、ゲストの接続を1つだけ受け付ける
  function hostGame(cb) {
    role = "host";
    const code = makeRoomCode();
    peer = new Peer(ROOM_PREFIX + code, { debug: 0 });
    peer.on("open", () => cb(code));
    peer.on("connection", (c) => {
      if (conn) { c.close(); return; } // 2人用なので2つ目の接続は拒否
      notify("connecting");
      wireConnection(c);
    });
    peer.on("error", (err) => notify("error", err && err.message));
  }

  // ゲスト：ルームコードを指定して接続
  function joinGame(roomCode, cb) {
    role = "guest";
    peer = new Peer({ debug: 0 });
    peer.on("open", () => {
      const c = peer.connect(ROOM_PREFIX + roomCode.trim().toUpperCase(), { reliable: true });
      notify("connecting");
      wireConnection(c);
      c.on("open", () => cb(true));
    });
    peer.on("error", (err) => { notify("error", err && err.message); cb(false, err && err.message); });
  }

  function send(msg) { if (conn && conn.open) conn.send(msg); }
  function isHost() { return role === "host"; }
  function isGuest() { return role === "guest"; }

  function disconnect() {
    if (conn) { try { conn.close(); } catch (e) {} }
    if (peer) { try { peer.destroy(); } catch (e) {} }
    conn = null; peer = null; role = null;
  }

  return { hostGame, joinGame, send, setHandlers, isHost, isGuest, disconnect };
})();
