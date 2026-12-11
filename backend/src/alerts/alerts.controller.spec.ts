import { AlertsController } from './alerts.controller';

describe('AlertsController', () => {
  it("returns only the signed-in user's alerts", async () => {
    const service = { getAlerts: jest.fn().mockResolvedValue([{ id: 'a1' }]) };
    const controller = new AlertsController(service as any);

    await expect(controller.getAlerts({ user: { id: 'user-1' } })).resolves.toEqual([{ id: 'a1' }]);
    expect(service.getAlerts).toHaveBeenCalledWith('user-1');
  });
});
