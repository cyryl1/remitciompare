jest.mock('../lib/firebase-admin', () => ({ auth: {} }));

import { UsersController } from './users.controller';

describe('UsersController', () => {
  it("reads preferences for the signed-in user only", async () => {
    const service = { getPreferences: jest.fn().mockResolvedValue({ emailAlerts: true }) };
    const controller = new UsersController(service as any);

    await expect(controller.getPreferences({ user: { id: 'user-1' } })).resolves.toEqual({ emailAlerts: true });
    expect(service.getPreferences).toHaveBeenCalledWith('user-1');
  });
});
