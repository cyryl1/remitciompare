import { GUARDS_METADATA } from '@nestjs/common/constants';
import { ValidationPipe } from '@nestjs/common';
import { AdminController } from './admin.controller';
import { AdminGuard } from '../auth/guards/admin.guard';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CreateReferralLinkDto } from './dto/referral-link.dto';

describe('AdminController', () => {
  it('requires both authentication and the admin role on every route', () => {
    const guards = Reflect.getMetadata(GUARDS_METADATA, AdminController);
    expect(guards).toEqual([JwtAuthGuard, AdminGuard]);
  });

  describe('CreateReferralLinkDto validation', () => {
    const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true });
    const validate = (body: unknown) =>
      pipe.transform(body, { type: 'body', metatype: CreateReferralLinkDto });

    it('accepts a valid link', async () => {
      await expect(
        validate({
          providerId: '0b6a2c55-6f0e-4d63-9a7a-1f2b3c4d5e6f',
          url: 'https://partner.example.com/ref/1',
          utmMedium: 'referral',
        }),
      ).resolves.toBeDefined();
    });

    it.each([
      ['a non-https url', { providerId: '0b6a2c55-6f0e-4d63-9a7a-1f2b3c4d5e6f', url: 'http://x.example.com' }],
      ['a non-uuid provider id', { providerId: 'wise', url: 'https://x.example.com' }],
      ['unknown fields', { providerId: '0b6a2c55-6f0e-4d63-9a7a-1f2b3c4d5e6f', url: 'https://x.example.com', clickCount: 99 }],
    ])('rejects %s', async (_label, body) => {
      await expect(validate(body)).rejects.toThrow();
    });
  });
});
