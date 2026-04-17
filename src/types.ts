export interface Player {
  id: string;
  name: string;
  color: string;
}

export interface Point {
  x: number;
  y: number;
}

export interface Stroke {
  id: string;
  playerId: string;
  tool: "pen" | "eraser";
  color: string;
  width: number;
  points: Point[];
  completed: boolean;
}

export type GameMode = "collaborative" | "battle";

// Client → Server
export type ClientMessage =
  | { type: "join"; name: string }
  | { type: "stroke_start"; strokeId: string; tool: "pen" | "eraser"; color: string; width: number; x: number; y: number }
  | { type: "stroke_point"; strokeId: string; points: Point[] }
  | { type: "stroke_end"; strokeId: string }
  | { type: "set_mode"; mode: GameMode }
  | { type: "reset" };

// Server → Client
export type ServerMessage =
  | { type: "init"; playerId: string; color: string; players: Player[]; strokes: Stroke[]; mode: GameMode; scores: Record<string, number> }
  | { type: "player_joined"; player: Player }
  | { type: "player_left"; playerId: string }
  | { type: "stroke_start"; playerId: string; strokeId: string; tool: "pen" | "eraser"; color: string; width: number; x: number; y: number }
  | { type: "stroke_point"; playerId: string; strokeId: string; points: Point[] }
  | { type: "stroke_end"; playerId: string; strokeId: string }
  | { type: "strokes_updated"; strokes: Stroke[] }
  | { type: "scores_updated"; scores: Record<string, number> }
  | { type: "mode_changed"; mode: GameMode }
  | { type: "reset" };
