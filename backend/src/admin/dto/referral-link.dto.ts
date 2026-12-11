import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  MaxLength,
} from 'class-validator';

class ReferralLinkFieldsDto {
  @ApiPropertyOptional({ example: 'remitcompare' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  utmSource?: string;

  @ApiPropertyOptional({ example: 'referral' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  utmMedium?: string;

  @ApiPropertyOptional({ example: 'gbp-ngn' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  utmCampaign?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class CreateReferralLinkDto extends ReferralLinkFieldsDto {
  @ApiProperty({ description: 'Provider id (Provider.id)' })
  @IsUUID()
  providerId: string;

  @ApiProperty({ example: 'https://partner.example.com/ref/123' })
  @IsUrl({ protocols: ['https'], require_protocol: true })
  url: string;
}

export class UpdateReferralLinkDto extends ReferralLinkFieldsDto {
  @ApiPropertyOptional({ example: 'https://partner.example.com/ref/123' })
  @IsOptional()
  @IsUrl({ protocols: ['https'], require_protocol: true })
  url?: string;
}
