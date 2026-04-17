# 機能仕様 — Spec

## ゲームモード

### Collaborative Mode
- 全プレイヤーが同じキャンバスに自由に描く
- 消しゴムは自分の線も相手の線も消せる
- スコアなし、勝敗なし
- ペン色は自由に選択できる

### Battle Mode
- 各プレイヤーにサーバー割り当ての固有色が付与される
- ペン色は自分の割り当て色に固定 (ピッカー無効化)
- 消しゴムで消せるのは**相手の線のみ** (自分の線は消せない)
- スコア = キャンバス上の自分のストローク数 (リアルタイム更新)
- タイマー・自動終了は未実装。リセットボタンで手動リセット

## プレイヤー

- 名前: 接続時に入力 (未入力なら "Player N" で自動採番)
- 色: サーバーが接続順に割り当て (8色ローテーション)
- 最大人数: 8人/ルーム

### プレイヤーカラーパレット

```
#EF4444  赤
#F97316  オレンジ
#EAB308  黄
#22C55E  緑
#3B82F6  青
#8B5CF6  紫
#EC4899  ピンク
#14B8A6  ティール
```

## ルームID

- 形式: `adjective-animal-number` (例: `swift-fox-42`)
- フロントエンドで生成。サーバー側に制約なし (任意の文字列を受け付ける)
- URL パラメータ `?room=<id>` で指定。なければルーム選択画面を表示

## WebSocket メッセージプロトコル

すべてのメッセージは JSON 文字列。`type` フィールドで discriminate する。

### クライアント → サーバー

```typescript
// ルーム参加 (接続直後 + 再接続時に送信)
{ type: "join"; name: string }

// ストローク開始
{
  type: "stroke_start";
  strokeId: string;    // crypto.randomUUID() で生成
  tool: "pen" | "eraser";
  color: string;       // collaborative の pen のみ有効。他は無視
  width: number;       // px
  x: number;
  y: number;
}

// ストローク中の座標追加 (throttle 16ms)
{
  type: "stroke_point";
  strokeId: string;
  points: Array<{ x: number; y: number }>;
}

// ストローク終了
{ type: "stroke_end"; strokeId: string }

// ゲームモード変更リクエスト (ホストのみ有効)
{ type: "set_mode"; mode: "collaborative" | "battle" }

// キャンバスリセットリクエスト (ホストのみ有効)
{ type: "reset" }
```

### サーバー → クライアント

```typescript
// 接続成功 & 初期状態 (join 受理後に送信)
{
  type: "init";
  playerId: string;
  color: string;
  players: Player[];
  strokes: Stroke[];
  mode: "collaborative" | "battle";
  scores: Record<string, number>;
}

// 他プレイヤー参加
{ type: "player_joined"; player: Player }

// プレイヤー退室
{ type: "player_left"; playerId: string }

// ストローク開始 (送信者を除く全員にブロードキャスト)
{
  type: "stroke_start";
  playerId: string;
  strokeId: string;
  tool: "pen" | "eraser";
  color: string;       // サーバーが確定した色 (battle は player.color, collaborative は msg.color)
  width: number;
  x: number;
  y: number;
}

// ストローク座標追加
{
  type: "stroke_point";
  playerId: string;
  strokeId: string;
  points: Array<{ x: number; y: number }>;
}

// ストローク終了
{ type: "stroke_end"; playerId: string; strokeId: string }

// 消しゴム処理後のストローク全体再送 (battle モードの eraser 後のみ)
{ type: "strokes_updated"; strokes: Stroke[] }

// スコア更新
{ type: "scores_updated"; scores: Record<string, number> }

// モード変更通知
{ type: "mode_changed"; mode: "collaborative" | "battle" }

// キャンバスリセット通知
{ type: "reset" }
```

## 型定義

```typescript
interface Player {
  id: string;
  name: string;
  color: string;
}

interface Stroke {
  id: string;
  playerId: string;
  tool: "pen" | "eraser";
  color: string;
  width: number;
  points: Array<{ x: number; y: number }>;
  completed: boolean;
}
```

## UI レイアウト

```
┌─────────────────────────────────────────────────┐
│  🎨 お絵かき対決  [swift-fox-42 📋]  [badge]  [●●]  │  ← Header
├─────────────────────────────────────────────────┤
│                                                 │
│                 Canvas                          │
│                                                 │
├─────────────────────────────────────────────────┤
│  [スコア表示 — battle モード時のみ]               │
├─────────────────────────────────────────────────┤
│  [ペン] [消しゴム] [色] [太さ]  [⚔ Battle] [リセット] │  ← Toolbar
└─────────────────────────────────────────────────┘
```

- Canvas はウィンドウサイズに追従 (ResizeObserver)
- モバイル対応: touch イベントで描画可能
- ホスト (最初の参加者) のみモード切替・リセットボタンが表示される

## ゲームフロー

```
1. / にアクセス → ルーム選択ダイアログ
   ├─ 「新しいルームを作る」→ ランダムID 生成 → URL 更新 → 名前入力へ
   └─ ルームID 入力 → URL 更新 → 名前入力へ

2. 名前入力ダイアログ → 「参加する」
   → WebSocket 接続 → join 送信 → init 受信 → ゲーム開始

3. Battle モード (ホストが切替)
   → mode_changed ブロードキャスト
   → 各プレイヤーが描き合い・消し合い
   → スコアはリアルタイム更新
   → リセットで再開
```

## エラーハンドリング

| ケース | 対処 |
|---|---|
| WebSocket 切断 | 3秒後に自動再接続 (最大 5 回)。再接続時に join を再送して状態復元 |
| 再接続成功 | init で最新状態を受け取りキャンバスを再描画 |
| 定員オーバー (9人目以降) | サーバーが 503 を返す |
| 不正メッセージ | サーバーは無視 (例外キャッチのみ) |
| ホスト以外がモード変更・リセット | サーバーが無視 |
