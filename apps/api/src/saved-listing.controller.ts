import {
  BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Headers, HttpCode,
  Inject, Injectable, NotFoundException, Post, Query, Req, UnauthorizedException, UseGuards,
  type CanActivate, type ExecutionContext,
} from '@nestjs/common';
import { IdentityError, SavedListingStore } from '@pachi/database';
import type { SavedListingChange, SavedListingResult } from '@pachi/contracts';
import { AuthGuard, type AuthenticatedRequest } from './auth.guard.js';

@Injectable()
export class SavedListingPrivacyGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    context.switchToHttp().getResponse<{setHeader(name: string, value: string): void}>()
      .setHeader('Cache-Control', 'private, no-store');
    return true;
  }
}

function actor(request: AuthenticatedRequest) {
  if (!request.principal) throw new UnauthorizedException();
  const { userId, session } = request.principal;
  return { userId, sessionId: session.id, securityVersion: session.securityVersion };
}

function failure(error: unknown): never {
  if (error instanceof IdentityError) {
    switch (error.code) {
      case 'AUTH_REQUIRED': throw new UnauthorizedException();
      case 'CAPABILITY_RESTRICTED': throw new ForbiddenException();
      case 'INVALID_INPUT': throw new BadRequestException();
      case 'PUBLIC_LISTING_NOT_FOUND': throw new NotFoundException();
      case 'IDEMPOTENCY_CONFLICT':
      case 'STALE_VERSION': throw new ConflictException();
    }
  }
  throw error;
}

@Controller('account/saved-listings')
@UseGuards(SavedListingPrivacyGuard, AuthGuard)
export class SavedListingController {
  constructor(@Inject('SAVED_LISTING_STORE') private readonly store: SavedListingStore) {}

  @Get()
  async list(@Req() request: AuthenticatedRequest, @Query() query: Record<string, unknown>) {
    if (Object.entries(query).some(([name, value]) =>
      !['listing_id', 'cursor'].includes(name) || typeof value !== 'string')) throw new BadRequestException();
    try {
      return await this.store.list(actor(request), query.listing_id as string | undefined, query.cursor as string | undefined);
    } catch (error) { failure(error); }
  }

  @Post()
  @HttpCode(200)
  async change(@Req() request: AuthenticatedRequest, @Headers('idempotency-key') key: string | undefined,
    @Body() input: SavedListingChange, @Query() query: Record<string, unknown>): Promise<SavedListingResult> {
    if (!key || Object.keys(query).length || !input || typeof input.listing_id !== 'string' ||
        Object.keys(input).some(name => !['listing_id', 'saved', 'expected_version'].includes(name))) {
      throw new BadRequestException();
    }
    try {
      return await this.store.change(actor(request), key, input);
    } catch (error) { failure(error); }
  }
}
