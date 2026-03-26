"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.addUserSocket = addUserSocket;
exports.removeUserSocket = removeUserSocket;
exports.getUserSockets = getUserSockets;
const byUserId = new Map();
function addUserSocket(userId, ws) {
    const set = byUserId.get(userId) ?? new Set();
    set.add(ws);
    byUserId.set(userId, set);
}
function removeUserSocket(userId, ws) {
    const set = byUserId.get(userId);
    if (!set)
        return;
    set.delete(ws);
    if (set.size === 0)
        byUserId.delete(userId);
}
function getUserSockets(userId) {
    return byUserId.get(userId) ?? new Set();
}
