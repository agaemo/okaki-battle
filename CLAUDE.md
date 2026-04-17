# okaki-battle — お絵かき対決

リアルタイム対戦お絵かきゲーム。Cloudflare Workers + Durable Objects + Canvas API で構築。

## プロジェクト概要

- **モード①** Collaborative Drawing — 全員が同じキャンバスに描く
- **モード②** Battle Mode — 相手の線を消せる対戦モード。面積占有率でスコアを競う
- WebSocket でストロークをリアルタイム同期

## 技術スタック

| レイヤー | 技術 |
|---|---|
| Edge Runtime | Cloudflare Workers |
| 状態管理 | Durable Objects (Hibernation API) |
| フロントエンド | Vanilla TS + Canvas API |
| ビルドツール | Wrangler v3 |
| 言語 | TypeScript |

## ディレクトリ構成

```
okaki-battle/
├── src/
│   ├── index.ts           # Worker エントリーポイント・ルーティング
│   ├── drawing-room.ts    # Durable Object — 接続管理・ストローク同期
│   ├── types.ts           # 共有型定義 (Message, Stroke, Player など)
│   └── templates/
│       └── client.html    # フロントエンド (Canvas + WebSocket)
├── docs/
│   ├── architecture.md
│   ├── spec.md
│   └── tasks.md
├── CLAUDE.md
├── wrangler.jsonc
├── package.json
└── tsconfig.json
```

## 開発ガイドライン

### コーディングルール

- TypeScript strict モード必須
- Worker / Durable Object 間で型定義を `types.ts` に集約する
- WebSocket メッセージは必ず `MessageType` で discriminated union にする
- Canvas 描画ロジックはフロントエンドのみ。バックエンドは座標データを中継するだけ

### Durable Objects のルール

- Hibernation API (`acceptWebSocket`) を使い、アイドル接続でコストを抑える
- `webSocketMessage` / `webSocketClose` / `webSocketError` を必ず実装する
- ゲーム状態 (ストローク履歴・プレイヤーリスト) は DO のメモリに保持する
  - Worker の再起動で揮発するが、ゲーム単位で許容する設計とする

### コメントルール

- WHY が自明でない箇所のみコメントを書く
- JSDoc / docstring の多用は禁止

## ローカル開発

```bash
mise install       # Node.js LTS をインストール
mise exec -- npm install
mise exec -- npm run dev   # wrangler dev でローカル起動
```

## デプロイ

```bash
mise exec -- npm run deploy   # wrangler deploy
```

## 参考

- [websocketsample (agaemo)](https://github.com/agaemo/websocketsample) — Hibernation API を使った DO + WebSocket の実装参考
- [Cloudflare Durable Objects Docs](https://developers.cloudflare.com/durable-objects/)
