import {
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { invalidRequest } from './app-error.js';

const IS_PUBLIC = 'isPublic';
/** The route works without an X-User-Id header. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Every request must name its user in X-User-Id. There is no real login. */
@Injectable()
export class UserGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!isPublic) readUserId(context.switchToHttp().getRequest<Request>());
    return true;
  }
}

/** Gives the controller the user id of the request. */
export const UserId = createParamDecorator((_data: unknown, context: ExecutionContext) =>
  readUserId(context.switchToHttp().getRequest<Request>()),
);

export function readUserId(request: Request): string {
  const userId = decode(request.header('x-user-id') ?? '').trim();
  if (userId === '' || [...userId].length > 50) {
    throw invalidRequest('The X-User-Id header must have 1 to 50 characters');
  }
  return userId;
}

/** HTTP headers cannot carry Arabic letters, so the web page sends names percent-encoded. */
function decode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value; // a plain name such as "50%"
  }
}
