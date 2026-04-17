# 🎨 お絵かき対決

リアルタイムお絵かき対決ゲーム。同じキャンバスに複数人で描き合い、バトルモードでは相手の線を消し合えます。

## 機能

- **Collaborative モード** — 全員が自由に同じキャンバスへ描く
- **Battle モード** — 自分の色で描き、消しゴムで相手の線だけを消せる。ストローク数でスコアを競う
- ルームID (`swift-fox-42` のような形式) でルームを作成・共有
- 最大 8 人まで同時接続
- モバイル (タッチ操作) 対応

## 技術スタック

| レイヤー | 技術 |
|---|---|
| Edge Runtime | Cloudflare Workers |
| 状態管理 | Durable Objects (Hibernation API) |
| フロントエンド | Vanilla JS + Canvas API |
| スタイル | Tailwind CSS (CDN) |
| ビルド / デプロイ | Wrangler v4 |
| ランタイム管理 | mise (Node.js LTS) |

## ローカル開発

```bash
# 初回セットアップ
mise trust .
mise exec -- npm install

# 開発サーバー起動 (http://localhost:8787)
mise exec -- npm run dev

# 型チェック
mise exec -- npm run type-check
```

## 使い方

1. `http://localhost:8787` を開く
2. 「新しいルームを作る」でルームを作成、または既存のルームIDを入力して参加
3. 名前を入力して「参加する」
4. 📋 ボタンでルーム URL をコピーして友達と共有

### Battle モード

ホスト (最初の参加者) が「⚔ Battle」ボタンでモード切替できます。

- ペンで描くと自分の色の線が追加される
- 消しゴムは**相手の線だけ**消せる (自分の線は消せない)
- スコア = キャンバス上の自分のストローク数
- 「リセット」でキャンバスと全スコアをリセット

## デプロイ

```bash
mise exec -- npm run deploy
```

Cloudflare アカウントへのログインが必要です (`wrangler login`)。

## アーキテクチャ

```
ブラウザ (Canvas API + WebSocket)
        │  wss://<worker>.workers.dev/ws?room=<roomId>
        ▼
Cloudflare Worker (ルーティング)
        │
        ▼
Durable Object: DrawingRoom
  ├─ プレイヤー管理 (serializeAttachment で Hibernation 対応)
  ├─ ストローク履歴・ブロードキャスト
  └─ 消しゴム交差判定 (Battle モード)
```

1ルーム = 1 Durable Object インスタンス。詳細は [`docs/architecture.md`](docs/architecture.md) を参照。
