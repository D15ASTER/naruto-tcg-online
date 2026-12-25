// Shared wire protocol between the Cloudflare Workers PvP server and ui/.
import type { Action, Format, GameState, PlayerId, Ruleset } from '../../engine/types';

export type Seat = 0 | 1;

export const EMOTE_IDS = ['gg', 'nice', 'thinking', 'rasengan', 'ouch', 'gl'] as const;
export type EmoteId = (typeof EMOTE_IDS)[number];
export const REDACTED_CARD_ID = 'HIDDEN';

export const seatToPlayer = (seat: Seat): PlayerId => (seat === 0 ? 'p1' : 'p2');
export const playerToSeat = (player: PlayerId): Seat => (player === 'p1' ? 0 : 1);

export interface DeckPayload {
  format?: Format;
  ruleset?: Ruleset;
  starterKey?: string;
  leaderId?: string;
  cardIds?: string[];
  counts?: Record<string, number>;
  summonCardId?: string;
  chakraIds?: string[];
}

export interface PlayerCosmetics {
  summon?: string;
  chakra?: string;
  sleeve?: string;
  cardSkins?: Record<string, string>;
  playmat?: string;
}

export type ClientMessage =
  | { type: 'join_queue'; name?: string; deck: DeckPayload; cosmetics?: PlayerCosmetics; clientId: string; targetQueueId?: string }
  | { type: 'leave_queue' }
  | { type: 'join_room'; code: string; name?: string; deck: DeckPayload; cosmetics?: PlayerCosmetics; clientId: string }
  | { type: 'action'; action: Action }
  | { type: 'rematch' }
  | { type: 'request_rematch' }
  | { type: 'resign' }
  | { type: 'emote'; emoteId: EmoteId }
  | { type: 'ping' };

export type ServerMessage =
  | { type: 'queued'; waiting: number }
  | { type: 'matched'; roomCode: string }
  | { type: 'room_waiting'; roomCode: string }
  | {
      type: 'state';
      roomCode: string;
      seat: Seat;
      state: GameState;
      legal: Action[];
      opponentName: string;
      opponentIsDev?: boolean;
      youIsDev?: boolean;
      opponentCosmetics: PlayerCosmetics;
      opponentConnected: boolean;
      /** Server time the disconnected opponent dropped (for the 60s reconnect countdown); null while both are connected. */
      opponentDisconnectedAtMs?: number | null;
      rematchVotes: number;
      yourRematchVote?: boolean;
      /** 240s online turn timer: absolute server deadline for whoever must act now (null when the game is over). */
      turnDeadlineMs?: number | null;
      serverNowMs?: number;
      turnDurationMs?: number;
      /** Set on the snapshot produced by a turn-timer timeout so clients can announce it. */
      timerNotice?: string;
    }
  | { type: 'error'; message: string }
  | { type: 'emote'; from: string; seat: Seat; emoteId: EmoteId }
  | { type: 'pong' };
