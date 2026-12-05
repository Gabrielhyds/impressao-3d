import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
} from '@nestjs/common';
import type { Request } from 'express';
import { ENV } from '../../config/config.module.js';
import type { Env } from '../../config/env.js';
import { isOriginAllowed } from './origin-check.js';

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
/** Webhooks (Shopee, fases seguintes) vêm de servidores, sem Origin: autenticam-se por assinatura. */
const WEBHOOK_PREFIX = '/api/v1/webhooks/';

@Injectable()
export class OriginCheckGuard implements CanActivate {
  constructor(@Inject(ENV) private readonly env: Env) {}

  canActivate(ctx: ExecutionContext): boolean {
    const req = ctx.switchToHttp().getRequest<Request>();
    if (!MUTATING_METHODS.has(req.method) || req.path.startsWith(WEBHOOK_PREFIX)) return true;
    if (!isOriginAllowed(req.get('origin'), req.get('referer'), this.env.PUBLIC_URL)) {
      throw new ForbiddenException('Origem não permitida');
    }
    return true;
  }
}
