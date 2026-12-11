const firebaseAuth = {
  getUserByEmail: jest.fn(),
  deleteUser: jest.fn(),
};
jest.mock('../lib/firebase-admin', () => ({ auth: firebaseAuth }));

import { NotFoundException } from '@nestjs/common';
import { UsersService } from './users.service';

describe('UsersService.deleteAccount', () => {
  function setup(user: unknown) {
    const prisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue(user),
        delete: jest.fn().mockResolvedValue(user),
      },
    };
    return { service: new UsersService(prisma as any, {} as any), prisma };
  }

  beforeEach(() => jest.resetAllMocks());

  it('deletes the Firebase account and the user record', async () => {
    const t = setup({ id: 'u1', email: 'u@example.invalid' });
    firebaseAuth.getUserByEmail.mockResolvedValue({ uid: 'fb-1' });

    await t.service.deleteAccount('u1');

    expect(firebaseAuth.deleteUser).toHaveBeenCalledWith('fb-1');
    expect(t.prisma.user.delete).toHaveBeenCalledWith({ where: { id: 'u1' } });
  });

  it('still deletes the user when they have no Firebase account', async () => {
    const t = setup({ id: 'u1', email: 'u@example.invalid' });
    firebaseAuth.getUserByEmail.mockRejectedValue({ code: 'auth/user-not-found' });

    await t.service.deleteAccount('u1');

    expect(t.prisma.user.delete).toHaveBeenCalled();
  });

  it('rejects an unknown user', async () => {
    const t = setup(null);
    await expect(t.service.deleteAccount('nope')).rejects.toThrow(NotFoundException);
  });
});
