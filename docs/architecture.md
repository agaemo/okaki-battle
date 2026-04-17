# システム設計 — Architecture

## 全体構成

```
ブラウザ (Canvas API + WebSocket)
        │  wss://okaki-battle.xxx.workers.dev/ws?room=<roomId>
        ▼
┌─────────────────────────┐
│  Cloudflare Worker      │  ルーティング・初期 HTML 配信
│  src/index.ts           │
└─────────┬───────────────┘
          │  DO stub.fetch() / WebSocket upgrade
          ▼
┌─────────────────────────┐
│  Durable Object         │  1ルーム = 1インスタンス
│  DrawingRoom            │  接続管理・ゲーム状態保持
│  src/drawing-room.ts    │  ストローク中継・スコア計算
└─────────────────────────┘
```

## Cloudflare Worker (src/index.ts)

### 責務
- `GET /` → クライアント HTML を返す
- `GET /ws?room=<id>` → 対応する DO インスタンスに WebSocket upgrade を委譲
- それ以外 → 404

### ルーム ID の解決

```
roomId = URL.searchParams.get("room") ?? "default"
stub   = env.DRAWING_ROOM.get(env.DRAWING_ROOM.idFromName(roomId))
```

## Durable Object — DrawingRoom (src/drawing-room.ts)

### 責務

| 機能 | 詳細 |
|---|---|
| 接続受付 | Hibernation API (`this.ctx.acceptWebSocket(ws)`) |
| プレイヤー管理 | join / leave イベント、色の割り当て |
| ストローク同期 | 受信ストロークを全接続に broadcast |
| ゲーム状態保持 | ストローク履歴・プレイヤーリスト・スコア |
| 新規参加者の同期 | 接続直後に現在の全ストロークを送信 (replay) |
| Hibernation 対応 | `serializeAttachment` でプレイヤー情報を永続化 |

### メモリ上の状態

```typescript
strokes: Stroke[]                    // 全ストローク履歴 (揮発性)
players: Map<WebSocket, Player>      // 接続中プレイヤー (揮発性、Hibernation 後に復元)
mode: "collaborative" | "battle"     // ゲームモード (揮発性)
scores: Record<string, number>       // playerId → スコア (揮発性)
usedColors: Set<string>              // 割り当て済み色 (揮発性、復元可)
```

### Hibernation API の使い方

Hibernation API を使うと、アイドル中は DO がスリープしてコストが発生しない。
メッセージ受信時に自動で再起動されるが、**インスタンス変数はリセットされる**。

対策: `ws.serializeAttachment()` でプレイヤー情報を WebSocket に添付し、
起動時に `ensurePlayersLoaded()` で `getWebSockets()` を走査して復元する。

```typescript
// WebSocket upgrade 受付
async fetch(request: Request) {
  // 実際の接続数は ctx.getWebSockets().length で取得 (Map は hibernation 後 0 になるため)
  if (this.ctx.getWebSockets().length >= MAX_PLAYERS) { ... }
  const { 0: client, 1: server } = new WebSocketPair();
  this.ctx.acceptWebSocket(server);   // ← Hibernation API
  return new Response(null, { status: 101, webSocket: client });
}

// join 時にプレイヤー情報を WebSocket に添付
ws.serializeAttachment({ player });

// Hibernation コールバック — 毎回 ensurePlayersLoaded() を呼ぶ
webSocketMessage(ws, msg) {
  this.ensurePlayersLoaded();
  // ...
}

// 復元ロジック
private ensurePlayersLoaded() {
  if (this.players.size > 0) return;
  for (const ws of this.ctx.getWebSockets()) {
    const { player } = ws.deserializeAttachment();
    this.players.set(ws, player);
    // ...
  }
}
```

### ストロークの色決定ロジック

```
pen ストローク:
  collaborative モード → クライアント送信の color をそのまま使用
  battle モード        → サーバー割り当ての player.color を強制 (改ざん防止)

eraser ストローク:
  どちらのモードも color は不使用 (canvas の destination-out で消去)
```

## フロントエンド (src/templates/client.html)

### 主要コンポーネント

```
client.html
├── ルーム選択ダイアログ  新規作成 or 既存ルームID入力
├── 名前入力ダイアログ    参加ルーム名を表示して確認
├── Header               ルームID表示 + URL コピーボタン + プレイヤー一覧
├── <canvas id="canvas"> 描画領域
├── ToolBar              ペン/消しゴム/色選択/太さ + モード切替/リセット
└── ScoreBoard           スコア表示 (battle モードのみ)
```

### ルームID の生成

`adjective-animal-number` 形式でランダム生成 (例: `swift-fox-42`)。
`history.replaceState` で URL を書き換え、ページリロードなしでルームを確定。

### 描画フロー

```
mousedown/touchstart
  → ストローク開始 (ローカル即時描画)
  → stroke_start 送信

mousemove/touchmove (ポインタ押下中)
  → 座標追加 (ローカル即時描画)
  → stroke_point 送信 (throttle: 16ms)

mouseup/touchend
  → stroke_end 送信

受信メッセージ (stroke_start/point/end)
  → リモートプレイヤーの座標をキャンバスに描画
```

### 再接続フロー

```
ws.onclose
  → 3秒後に connect() を再実行 (最大 5 回)
  → ws.onopen で playerName を見て join を再送
  → サーバーから init を受け取りキャンバスを再描画
```

## wrangler.jsonc

```jsonc
{
  "name": "okaki-battle",
  "main": "src/index.ts",
  "compatibility_date": "2025-04-16",
  "compatibility_flags": ["nodejs_compat"],
  "durable_objects": {
    "bindings": [{ "name": "DRAWING_ROOM", "class_name": "DrawingRoom" }]
  },
  "migrations": [{ "tag": "v1", "new_sqlite_classes": ["DrawingRoom"] }],
  "rules": [{ "type": "Text", "globs": ["**/*.html"], "fallthrough": false }]
}
```

## スケーリング特性

- 1ルーム = 1 DO インスタンス → ルームが増えれば水平スケール
- 同一ルームの最大接続数: 8人 (PLAYER_COLORS の色数に合わせた上限)
- ストローク履歴はメモリのみ (永続化なし) — DO 再起動でリセットされる既知の制限
