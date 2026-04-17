import type { Player, Stroke, ClientMessage, ServerMessage, GameMode, Point } from "./types";

const PLAYER_COLORS = [
  "#EF4444", "#F97316", "#EAB308", "#22C55E",
  "#3B82F6", "#8B5CF6", "#EC4899", "#14B8A6",
];
const MAX_PLAYERS = 8;

interface Env {}

export class DrawingRoom implements DurableObject {
  private strokes: Stroke[] = [];
  private players: Map<WebSocket, Player> = new Map();
  private mode: GameMode = "collaborative";
  private scores: Record<string, number> = {};
  private usedColors: Set<string> = new Set();

  constructor(private ctx: DurableObjectState, private env: Env) {}

  // Hibernation 後の再起動時に serializeAttachment からプレイヤー情報を復元する
  private ensurePlayersLoaded(): void {
    if (this.players.size > 0) return;
    for (const ws of this.ctx.getWebSockets()) {
      const attachment = ws.deserializeAttachment() as { player: Player } | null;
      if (!attachment) continue;
      this.players.set(ws, attachment.player);
      this.usedColors.add(attachment.player.color);
      if (!(attachment.player.id in this.scores)) {
        this.scores[attachment.player.id] = 0;
      }
    }
  }

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("Expected WebSocket", { status: 426 });
    }
    // hibernation 後も実際の接続数を正しく数える
    if (this.ctx.getWebSockets().length >= MAX_PLAYERS) {
      return new Response("Room full", { status: 503 });
    }
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): void {
    this.ensurePlayersLoaded();
    let msg: ClientMessage;
    try {
      msg = JSON.parse(typeof message === "string" ? message : new TextDecoder().decode(message)) as ClientMessage;
    } catch {
      return;
    }

    switch (msg.type) {
      case "join":
        this.handleJoin(ws, msg.name);
        break;
      case "stroke_start":
        this.handleStrokeStart(ws, msg);
        break;
      case "stroke_point":
        this.handleStrokePoint(ws, msg);
        break;
      case "stroke_end":
        this.handleStrokeEnd(ws, msg.strokeId);
        break;
      case "set_mode":
        this.handleSetMode(ws, msg.mode);
        break;
      case "reset":
        this.handleReset(ws);
        break;
    }
  }

  webSocketClose(ws: WebSocket): void {
    this.ensurePlayersLoaded();
    const player = this.players.get(ws);
    if (!player) return;
    this.usedColors.delete(player.color);
    this.players.delete(ws);
    delete this.scores[player.id];
    this.broadcast({ type: "player_left", playerId: player.id });
  }

  webSocketError(ws: WebSocket): void {
    this.webSocketClose(ws);
  }

  private handleJoin(ws: WebSocket, name: string): void {
    const color = PLAYER_COLORS.find((c) => !this.usedColors.has(c)) ?? PLAYER_COLORS[0];
    this.usedColors.add(color);

    const player: Player = {
      id: crypto.randomUUID(),
      name: name.trim() || `Player ${this.players.size + 1}`,
      color,
    };
    this.players.set(ws, player);
    this.scores[player.id] = 0;
    // Hibernation 後に復元できるよう WebSocket にプレイヤー情報を添付
    ws.serializeAttachment({ player });

    // 既存プレイヤーに参加を通知
    this.broadcast({ type: "player_joined", player }, ws);

    // 新規参加者に現在の状態を送信
    const init: ServerMessage = {
      type: "init",
      playerId: player.id,
      color: player.color,
      players: [...this.players.values()],
      strokes: this.strokes,
      mode: this.mode,
      scores: { ...this.scores },
    };
    ws.send(JSON.stringify(init));
  }

  private handleStrokeStart(ws: WebSocket, msg: Extract<ClientMessage, { type: "stroke_start" }>): void {
    const player = this.players.get(ws);
    if (!player) return;

    const stroke: Stroke = {
      id: msg.strokeId,
      playerId: player.id,
      tool: msg.tool,
      color: msg.tool === "pen" ? (this.mode === "battle" ? player.color : msg.color) : "#000000",
      width: msg.width,
      points: [{ x: msg.x, y: msg.y }],
      completed: false,
    };
    this.strokes.push(stroke);

    this.broadcast(
      { type: "stroke_start", playerId: player.id, strokeId: msg.strokeId, tool: msg.tool, color: stroke.color, width: msg.width, x: msg.x, y: msg.y },
      ws
    );
  }

  private handleStrokePoint(ws: WebSocket, msg: Extract<ClientMessage, { type: "stroke_point" }>): void {
    const player = this.players.get(ws);
    if (!player) return;

    const stroke = this.strokes.find((s) => s.id === msg.strokeId);
    if (stroke) stroke.points.push(...msg.points);

    this.broadcast({ type: "stroke_point", playerId: player.id, strokeId: msg.strokeId, points: msg.points }, ws);
  }

  private handleStrokeEnd(ws: WebSocket, strokeId: string): void {
    const player = this.players.get(ws);
    if (!player) return;

    const stroke = this.strokes.find((s) => s.id === strokeId);
    if (stroke) {
      stroke.completed = true;

      if (stroke.tool === "eraser" && this.mode === "battle") {
        this.applyEraser(stroke, player.id);
        return; // applyEraser が broadcast する
      }

      if (stroke.tool === "pen") {
        this.scores[player.id] = (this.scores[player.id] ?? 0) + 1;
        this.broadcastScores();
      }
    }

    this.broadcast({ type: "stroke_end", playerId: player.id, strokeId }, ws);
  }

  private handleSetMode(ws: WebSocket, mode: GameMode): void {
    // 最初の接続者のみモード変更を許可
    const players = [...this.players.values()];
    const host = players[0];
    const requester = this.players.get(ws);
    if (!requester || host.id !== requester.id) return;

    this.mode = mode;
    this.broadcast({ type: "mode_changed", mode });
  }

  private handleReset(ws: WebSocket): void {
    const players = [...this.players.values()];
    const host = players[0];
    const requester = this.players.get(ws);
    if (!requester || host.id !== requester.id) return;

    this.strokes = [];
    for (const id of Object.keys(this.scores)) this.scores[id] = 0;
    this.broadcast({ type: "reset" });
  }

  // battle モード: 消しゴムストロークに交差する相手のストロークを削除
  private applyEraser(eraserStroke: Stroke, eraserPlayerId: string): void {
    const eraserRadius = eraserStroke.width / 2;
    const removed = new Set<string>();

    for (const stroke of this.strokes) {
      if (stroke.tool !== "pen") continue;
      if (stroke.playerId === eraserPlayerId) continue; // 自分の線は消せない

      outer: for (const ep of eraserStroke.points) {
        for (let i = 0; i < stroke.points.length - 1; i++) {
          const a = stroke.points[i];
          const b = stroke.points[i + 1];
          const dist = pointToSegmentDistance(ep, a, b);
          if (dist < eraserRadius + stroke.width / 2) {
            removed.add(stroke.id);
            break outer;
          }
        }
        // 1点だけのストロークにも対応
        if (stroke.points.length === 1) {
          const dist = Math.hypot(ep.x - stroke.points[0].x, ep.y - stroke.points[0].y);
          if (dist < eraserRadius + stroke.width / 2) {
            removed.add(stroke.id);
            break outer;
          }
        }
      }
    }

    if (removed.size > 0) {
      // 消されたストロークのオーナーのスコアを減算
      for (const strokeId of removed) {
        const s = this.strokes.find((x) => x.id === strokeId);
        if (s && this.scores[s.playerId] !== undefined) {
          this.scores[s.playerId] = Math.max(0, this.scores[s.playerId] - 1);
        }
      }
      this.strokes = this.strokes.filter((s) => !removed.has(s.id));
      this.broadcast({ type: "strokes_updated", strokes: this.strokes });
      this.broadcastScores();
    } else {
      // 何も消えなくてもストローク終了は通知する
      const player = [...this.players.entries()].find(([, p]) => p.id === eraserPlayerId)?.[1];
      if (player) {
        this.broadcast({ type: "stroke_end", playerId: player.id, strokeId: eraserStroke.id });
      }
    }
  }

  private broadcastScores(): void {
    this.broadcast({ type: "scores_updated", scores: { ...this.scores } });
  }

  private broadcast(msg: ServerMessage, exclude?: WebSocket): void {
    const data = JSON.stringify(msg);
    for (const [ws] of this.players) {
      if (ws !== exclude) ws.send(data);
    }
  }
}

function pointToSegmentDistance(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}
