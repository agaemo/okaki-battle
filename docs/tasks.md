# 実装タスク一覧 — Tasks

優先度: 🔴 必須 / 🟡 重要 / 🟢 あればよい
ステータス: ✅ 完了 / [ ] 未着手

---

## Phase 1 — プロジェクト初期化

- ✅ 🔴 `package.json` / `wrangler.jsonc` / `tsconfig.json` / `.mise.toml` 作成
- ✅ 🔴 `wrangler.jsonc` を設計通りに設定 (DO バインディング・マイグレーション)
- ✅ 🔴 `tsconfig.json` で strict モード有効化
- ✅ 🔴 `src/types.ts` に共有型定義を実装 (`Player`, `Stroke`, 全 Message 型)

## Phase 2 — バックエンド (Durable Object)

- ✅ 🔴 `src/drawing-room.ts` — DrawingRoom クラスの骨格
  - Hibernation API (`ctx.acceptWebSocket`) で WebSocket 受付
  - `webSocketMessage` / `webSocketClose` / `webSocketError` 実装
- ✅ 🔴 `join` メッセージ処理
  - プレイヤー追加、色割り当て、`init` メッセージ送信 (全ストローク replay)
  - 他プレイヤーに `player_joined` ブロードキャスト
- ✅ 🔴 `stroke_start` / `stroke_point` / `stroke_end` 処理
  - 送信者以外の全接続にブロードキャスト
  - `stroke_end` 受信時にストローク履歴に保存
- ✅ 🔴 `player_left` 処理 (`webSocketClose` で検知)
- ✅ 🟡 消しゴム処理 (battle mode)
  - `stroke_end` で tool が `eraser` のとき: 交差する相手ストロークを削除
  - 削除後に `strokes_updated` を全員にブロードキャスト
  - スコア再計算 → `scores_updated` ブロードキャスト
- ✅ 🟡 `set_mode` / `reset` メッセージ処理
- ✅ 🟡 Hibernation 対応: `serializeAttachment` でプレイヤー情報を WebSocket に添付、`ensurePlayersLoaded` で復元
- ✅ 🟡 定員チェックを `ctx.getWebSockets().length` で正しく行う

## Phase 3 — Worker ルーティング

- ✅ 🔴 `src/index.ts` — ルーティング実装
  - `GET /` → client.html 返却
  - `GET /ws?room=<id>` → DO へ WebSocket upgrade 委譲
  - その他 → 404

## Phase 4 — フロントエンド基盤

- ✅ 🔴 `src/templates/client.html` — Canvas + WebSocket クライアント
- ✅ 🔴 WebSocket 接続 & 再接続ロジック
  - `proto` を `location.protocol` から自動判定 (ws / wss)
  - 切断時 3 秒後に自動再接続 (最大 5 回)
  - **再接続時に `join` を再送** (`playerName` を保持して `ws.onopen` で送信)
- ✅ 🔴 `init` メッセージ受信 → Canvas に全ストロークを再描画
- ✅ 🔴 マウス/タッチ イベントで描画
  - `mousedown` → `stroke_start` 送信
  - `mousemove` (throttle 16ms) → `stroke_point` 送信
  - `mouseup` → `stroke_end` 送信
- ✅ 🔴 リモートストロークの受信描画

## Phase 5 — フロントエンド UI

- ✅ 🔴 ToolBar: ペン / 消しゴム 切り替え
- ✅ 🔴 ToolBar: 線の太さスライダー
- ✅ 🟡 ToolBar: ペン色選択 (collaborative モード、battle 時は無効化)
- ✅ 🟡 PlayerList: 接続中プレイヤー表示 (色付きアイコン)
- ✅ 🟡 ScoreBoard: battle モード時のスコア表示
- ✅ 🟡 モード切替ボタン (ホストのみ表示)
- ✅ 🟡 キャンバスリセットボタン (ホストのみ表示)
- ✅ 🟢 Canvas の ResizeObserver 対応 (ウィンドウリサイズで再描画)
- [ ] 🟢 タイマー表示 (battle モード 3 分カウントダウン)
- [ ] 🟢 ゲーム終了時の結果モーダル

## Phase 6 — polish & デプロイ

- ✅ 🟡 モバイル対応 (touch イベント)
- ✅ 🟡 参加時の名前入力ダイアログ
- ✅ 🟡 ルーム選択 UI
  - `adjective-animal-number` 形式のランダムルームID生成 (例: `swift-fox-42`)
  - 既存ルームIDを入力して参加
  - `history.replaceState` で URL を更新
- ✅ 🟡 ルーム URL 共有ボタン (clipboard にコピー + トースト通知)
- ✅ 🟢 Tailwind CSS でスタイリング
- ✅ 🟢 入退室トースト通知
- [ ] 🔴 `wrangler deploy` で本番デプロイ・動作確認

---

## 実装済みの主なバグ修正

| # | 内容 |
|---|---|
| 1 | collaborative モードで色変更が相手に伝わらない → サーバーが `msg.color` を無視して `player.color` を使っていた |
| 2 | 再接続後に `join` が再送されず操作不能になる → `playerName` を保持して `onopen` で再送 |
| 3 | Hibernation 後に `this.players` が消えて全メッセージ無視 → `serializeAttachment` + `ensurePlayersLoaded` で対応 |
| 4 | 定員チェックが Hibernation 後に機能しない → `ctx.getWebSockets().length` を使用 |
