import { WebSocket } from 'ws';

const byUserId = new Map<string, Set<WebSocket>>();

export function addUserSocket(userId: string, ws: WebSocket) {
  const set = byUserId.get(userId) ?? new Set<WebSocket>();
  set.add(ws);
  byUserId.set(userId, set);
}

export function removeUserSocket(userId: string, ws: WebSocket) {
  const set = byUserId.get(userId);
  if (!set) return;
  set.delete(ws);
  if (set.size === 0) byUserId.delete(userId);
}

export function getUserSockets(userId: string): Set<WebSocket> {
  return byUserId.get(userId) ?? new Set<WebSocket>();
}

