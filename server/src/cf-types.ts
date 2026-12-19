// Minimal Cloudflare Workers & Durable Objects interfaces so server/ typechecks
// cleanly under both root tsc (no extra installs) and wrangler deploy.

export interface CfWebSocket {
  accept(): void;
  send(message: string): void;
  close(code?: number, reason?: string): void;
  addEventListener(type: 'message', listener: (ev: { data: unknown }) => void): void;
  addEventListener(type: 'close' | 'error', listener: (ev: unknown) => void): void;
}

export interface CfWebSocketPair {
  0: CfWebSocket;
  1: CfWebSocket;
}

export interface CfWebSocketPairCtor {
  new (): CfWebSocketPair;
}

export interface CfDurableObjectId {
  toString(): string;
}

export interface CfDurableObjectStub {
  fetch(input: Request | string, init?: RequestInit): Promise<Response>;
}

export interface CfDurableObjectNamespace {
  idFromName(name: string): CfDurableObjectId;
  get(id: CfDurableObjectId): CfDurableObjectStub;
}

export interface CfDurableObjectStorage {
  setAlarm?(scheduledTime: number): Promise<void>;
  deleteAlarm?(): Promise<void>;
}

export interface CfDurableObjectState {
  id: CfDurableObjectId;
  storage?: CfDurableObjectStorage;
}

export interface Env {
  ROOMS: CfDurableObjectNamespace;
  MATCHMAKER: CfDurableObjectNamespace;
}

export function createWebSocketPair(): [CfWebSocket, CfWebSocket] {
  const Ctor = (globalThis as unknown as { WebSocketPair?: CfWebSocketPairCtor }).WebSocketPair;
  if (!Ctor) throw new Error('WebSocketPair is only available in the Cloudflare Workers runtime');
  const pair = new Ctor();
  return [pair[0], pair[1]];
}

export function webSocketResponse(client: CfWebSocket): Response {
  // Cloudflare Workers extends ResponseInit with { webSocket } on 101 Switching Protocols.
  return new Response(null, { status: 101, webSocket: client } as unknown as ResponseInit);
}
