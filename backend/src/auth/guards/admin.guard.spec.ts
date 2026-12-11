import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { AdminGuard } from './admin.guard';

const contextFor = (user: unknown) =>
  ({
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  }) as unknown as ExecutionContext;

describe('AdminGuard', () => {
  const guard = new AdminGuard();

  it('allows admins', () => {
    expect(guard.canActivate(contextFor({ id: 'u1', role: 'ADMIN' }))).toBe(true);
  });

  it.each([
    ['a normal user', { id: 'u1', role: 'USER' }],
    ['no user', undefined],
  ])('rejects %s', (_label, user) => {
    expect(() => guard.canActivate(contextFor(user))).toThrow(ForbiddenException);
  });
});
