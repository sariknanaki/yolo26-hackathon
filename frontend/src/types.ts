export interface Detection {
  id: string;
  class_name: string;
  confidence: number;
  bbox: [number, number, number, number];
}

export interface RestrictedZone {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PolicyEvent {
  rule_id: string;
  decision: string;
  message: string;
  policy_pack: string;
  timestamp: string;
  receipt_hash: string;
  event_type?: "triggered" | "resolved" | "unlock";
  receipt?: Record<string, unknown>;
}

export interface Fingertip {
  x: number;
  y: number;
  raw_x?: number;
  raw_y?: number;
  handedness?: string;
  landmarks?: { x: number; y: number }[];
  ts?: number;
}

export interface AppState {
  mode: string;
  enterprise_unlocked: boolean;
  unlock_progress: number;
  unlock_sequence: string[];
  unlock_buffer: string[];
  active_policy_pack: string;
  current_decision: string | null;
  current_message: string | null;
  after_hours: boolean;
  restricted_zone: RestrictedZone;
  demo_replay: boolean;
  model_variant: string;
  frame_id?: number;
  image_b64?: string;
  detections?: Detection[];
  events?: PolicyEvent[];
  new_events?: PolicyEvent[];
  fingertip?: Fingertip | null;
  hand_tracking_available?: boolean;
}
