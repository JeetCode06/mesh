import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  OnGatewayConnection,
  OnGatewayDisconnect,
  MessageBody,
  ConnectedSocket,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { Logger, OnModuleDestroy } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { UsersService } from '../users/users.service';

export interface PollResults {
  pollId: string;
  question: string;
  options: { text: string; votes: number; percentage: number }[];
  total_votes: number;
  is_active: boolean;
}

// restrict WebSocket CORS to configured origins (prevent wildcard default)
const getAllowedOrigins = (): string | string[] => {
  const configuredOrigins = process.env.ALLOWED_ORIGINS;
  if (configuredOrigins) {
    return configuredOrigins.split(',').map((o) => o.trim());
  }
  // Default to localhost for development; production MUST set ALLOWED_ORIGINS
  // Do NOT default to '*' as it allows CORS from any origin
  return [
    'http://localhost:3000',
    'http://localhost:3001',
    'http://localhost:8080',
  ];
};

@WebSocketGateway({
  cors: {
    origin: getAllowedOrigins(),
    credentials: true,
  },
  namespace: 'polls',
})
export class PollsGateway
  implements OnGatewayConnection, OnGatewayDisconnect, OnModuleDestroy
{
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(PollsGateway.name);

  // Debounce map: pollId → NodeJS.Timeout
  private readonly debounceMap = new Map<
    string,
    ReturnType<typeof setTimeout>
  >();

  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    // inject UsersService to verify token_version
    private readonly usersService: UsersService,
  ) {}

  // clear all debounce timers on shutdown to prevent leaked handles
  onModuleDestroy(): void {
    for (const timer of this.debounceMap.values()) {
      clearTimeout(timer);
    }
    this.debounceMap.clear();
  }

  // ── Lifecycle ─────────────────────────────────────────────────────────────

  async handleConnection(client: Socket): Promise<void> {
    const raw =
      (client.handshake.auth?.token as string | undefined) ??
      client.handshake.headers?.authorization;
    const token = raw?.replace(/^Bearer\s+/i, '');

    if (!token) {
      this.logger.warn(`WS connection rejected — no token (${client.id})`);
      client.disconnect(true);
      return;
    }

    try {
      const secret = this.configService.getOrThrow<string>('JWT_SECRET');
      const payload = this.jwtService.verify<{
        sub: string;
        tv?: number;
        twofa_pending?: boolean;
      }>(token, { secret });

      // reject tokens with twofa_pending (incomplete 2FA login)
      if (payload.twofa_pending === true) {
        this.logger.warn(`WS connection rejected — 2FA pending (${client.id})`);
        client.disconnect(true);
        return;
      }

      // verify token_version matches current DB value
      if (payload.tv !== undefined) {
        const user = await this.usersService.findOne(payload.sub);
        if (!user || (user.token_version ?? 0) !== payload.tv) {
          this.logger.warn(
            `WS connection rejected — stale token_version (${client.id})`,
          );
          client.disconnect(true);
          return;
        }
      }

      client.data.userId = payload.sub;
    } catch {
      this.logger.warn(`WS connection rejected — invalid token (${client.id})`);
      client.disconnect(true);
      return;
    }

    this.logger.debug(
      `WS connected: ${client.id} (user: ${client.data.userId as string})`,
    );
  }

  handleDisconnect(client: Socket): void {
    this.logger.debug(`WS disconnected: ${client.id}`);
  }

  // ── Client → Server messages ──────────────────────────────────────────────

  @SubscribeMessage('join_event')
  async handleJoinEvent(
    @MessageBody() data: { eventId: string },
    @ConnectedSocket() client: Socket,
  ): Promise<void> {
    await client.join(`event:${data.eventId}`);
    this.logger.debug(`${client.id} joined room event:${data.eventId}`);
  }

  @SubscribeMessage('leave_event')
  async handleLeaveEvent(
    @MessageBody() data: { eventId: string },
    @ConnectedSocket() client: Socket,
  ): Promise<void> {
    await client.leave(`event:${data.eventId}`);
  }

  // ── Server → Client broadcasts ────────────────────────────────────────────

  broadcastPollActivated(
    eventId: string,
    poll: { pollId: string; question: string; options: string[] },
  ): void {
    this.server.to(`event:${eventId}`).emit('poll.activated', poll);
  }

  broadcastVoteUpdate(eventId: string, results: PollResults): void {
    const existing = this.debounceMap.get(results.pollId);
    if (existing) clearTimeout(existing);

    const timer = setTimeout(() => {
      this.server.to(`event:${eventId}`).emit('poll.vote_update', results);
      this.debounceMap.delete(results.pollId);
    }, 500);

    this.debounceMap.set(results.pollId, timer);
  }

  broadcastPollClosed(
    eventId: string,
    pollId: string,
    finalResults: PollResults,
  ): void {
    const existing = this.debounceMap.get(pollId);
    if (existing) {
      clearTimeout(existing);
      this.debounceMap.delete(pollId);
    }
    this.server
      .to(`event:${eventId}`)
      .emit('poll.closed', { pollId, finalResults });
  }
}
