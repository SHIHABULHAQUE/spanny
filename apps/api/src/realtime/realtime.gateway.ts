import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { JwtPayload } from '@spanny/core';
import { Server, Socket } from 'socket.io';

/**
 * Single Socket.IO gateway (ARCHITECTURE.md §4.4, §6).
 * Auth: JWT in handshake `auth.token`. Rooms: customer:{id} / provider:{id}; booking:{id}
 * rooms are joined by the tracking module once it verifies the user belongs to the booking.
 * Event handlers (loc:update, presence:*) are added when the tracking module is built.
 */
@WebSocketGateway({ transports: ['websocket'] })
export class RealtimeGateway implements OnGatewayConnection, OnGatewayDisconnect {
  private readonly logger = new Logger(RealtimeGateway.name);

  @WebSocketServer() server: Server;

  constructor(private readonly jwt: JwtService) {}

  async handleConnection(client: Socket) {
    try {
      const token = client.handshake.auth?.token as string | undefined;
      if (!token) throw new Error('missing token');
      const payload = await this.jwt.verifyAsync<JwtPayload>(token);
      if (payload.aud === 'admin') throw new Error('admins do not use the realtime channel');

      client.data.user = payload;
      await client.join(`${payload.aud}:${payload.sub}`);
    } catch (err) {
      this.logger.debug(`WS rejected: ${(err as Error).message}`);
      client.disconnect(true);
    }
  }

  handleDisconnect(client: Socket) {
    // Tracking module will mark providers offline / clear loc:p:{id} here as needed.
    this.logger.debug(`WS disconnected ${client.id}`);
  }
}
