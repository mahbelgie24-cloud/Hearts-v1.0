/**
 * src/services/room.service.js
 * Manages Room Metadata and Lifecycle in Redis.
 */
import { v4 as uuidv4 } from 'uuid';
import { getRedisClient } from '../config/redis.js';
import { withLock } from '../utils/lock.js';

const BOT_DEFAULT_NAMES = ['Abo-Rashed', 'Abo-Medhat', 'Saloom'];

export default class RoomService {
  static #getMetaKey(roomId) {
    return `room:meta:${roomId}`;
  }

  /**
   * Create a new waiting room
   */
  static async createRoom(hostId, hostName, settings = {}) {
    const roomId = uuidv4();
    const metaKey = this.#getMetaKey(roomId);
    const redis = getRedisClient();

    const room = {
      roomId,
      name: settings.name || `Room #${roomId.slice(0, 4)}`,
      status: 'waiting',
      createdAt: new Date().toISOString(),
      hostId,
      slots: [
        { slotIndex: 0, playerId: hostId, playerName: hostName, type: 'human', connected: true, socketId: null },
        { slotIndex: 1, playerId: null, playerName: null, type: 'empty', connected: false, socketId: null },
        { slotIndex: 2, playerId: null, playerName: null, type: 'empty', connected: false, socketId: null },
        { slotIndex: 3, playerId: null, playerName: null, type: 'empty', connected: false, socketId: null }
      ],
      spectators: [],
      gameId: null,
      settings: {
        botDifficulty: settings.botDifficulty || 'MEDIUM',
        maxSpectators: settings.maxSpectators || 10
      }
    };

    await redis.set(metaKey, JSON.stringify(room));
    // Add to a set of active rooms for lobby listing
    await redis.sAdd('rooms:active', roomId);

    return { roomId, room };
  }

  /**
   * Get room metadata
   */
  static async getRoom(roomId) {
    const redis = getRedisClient();
    const data = await redis.get(this.#getMetaKey(roomId));
    return data ? JSON.parse(data) : null;
  }

  /**
   * Add a human player to an available slot
   */
  static async joinRoom(roomId, playerId, playerName, socketId) {
    const lockKey = `lock:room:${roomId}`;
    return await withLock(lockKey, async () => {
      const room = await this.getRoom(roomId);
      if (!room) throw new Error('ROOM_NOT_FOUND');
      if (room.status !== 'waiting') throw new Error('GAME_ALREADY_STARTED');

      // Check if player is already in a slot (reconnection)
      const existingSlot = room.slots.find(s => s.playerId === playerId);
      if (existingSlot) {
        existingSlot.connected = true;
        existingSlot.socketId = socketId;
        await this.#saveRoom(room);
        return { room, slotIndex: existingSlot.slotIndex };
      }

      // Find first empty slot
      const emptySlot = room.slots.find(s => s.type === 'empty');
      if (!emptySlot) throw new Error('ROOM_FULL');

      emptySlot.playerId = playerId;
      emptySlot.playerName = playerName;
      emptySlot.type = 'human';
      emptySlot.connected = true;
      emptySlot.socketId = socketId;

      await this.#saveRoom(room);
      return { room, slotIndex: emptySlot.slotIndex };
    });
  }

  /**
   * Fill empty slots with AI bots
   */
  static async fillWithBots(roomId, difficulty) {
    const room = await this.getRoom(roomId);
    if (!room) return null;

    room.slots.forEach((slot, index) => {
      if (slot.type === 'empty') {
        slot.playerId = `bot-${uuidv4().slice(0, 8)}`;
        const botIdx = (index - 1 + BOT_DEFAULT_NAMES.length) % BOT_DEFAULT_NAMES.length;
        slot.playerName = BOT_DEFAULT_NAMES[botIdx];
        slot.type = 'bot';
        slot.connected = true;
      }
    });

    await this.#saveRoom(room);
    return room;
  }

  /**
   * Update connection status
   */
  static async setPlayerConnected(roomId, playerId, connected, socketId = null) {
    const room = await this.getRoom(roomId);
    if (!room) return null;

    const slot = room.slots.find(s => s.playerId === playerId);
    if (slot) {
      slot.connected = connected;
      if (socketId) slot.socketId = socketId;
    }

    await this.#saveRoom(room);
    return room;
  }

  /**
   * Add a spectator
   */
  static async addSpectator(roomId, socketId, userId) {
    const room = await this.getRoom(roomId);
    if (!room) return null;
    
    if (room.spectators.length >= room.settings.maxSpectators) {
      throw new Error('SPECTATOR_LIMIT_REACHED');
    }

    room.spectators.push({ socketId, userId, joinedAt: new Date().toISOString() });
    await this.#saveRoom(room);
    return room;
  }

  /**
   * Remove a spectator
   */
  static async removeSpectator(roomId, socketId) {
    const room = await this.getRoom(roomId);
    if (!room) return null;

    room.spectators = room.spectators.filter(s => s.socketId !== socketId);
    await this.#saveRoom(room);
    return room;
  }

  /**
   * List rooms for lobby
   */
  static async listRooms(statusFilter = null) {
    const redis = getRedisClient();
    const roomIds = await redis.sMembers('rooms:active');
    const rooms = [];

    for (const id of roomIds) {
      const room = await this.getRoom(id);
      if (room && (!statusFilter || room.status === statusFilter)) {
        rooms.push(room);
      }
    }
    return rooms;
  }

  /**
   * Transition room status
   */
  static async setStatus(roomId, status) {
    const room = await this.getRoom(roomId);
    if (!room) return null;
    
    room.status = status;
    if (status === 'finished') {
      const redis = getRedisClient();
      await redis.sRem('rooms:active', roomId);
    }

    await this.#saveRoom(room);
    return room;
  }

  static async #saveRoom(room) {
    const redis = getRedisClient();
    await redis.set(this.#getMetaKey(room.roomId), JSON.stringify(room));
  }
}
