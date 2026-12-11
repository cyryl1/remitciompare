import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Priority } from '../comparison.service';

const CURRENCY_CODE = /^[A-Z]{3}$/;

export class SavedQuoteDto {
  @ApiProperty({ example: 'wise' })
  @IsString()
  @MaxLength(50)
  providerSlug: string;

  @ApiProperty({ example: 'Wise' })
  @IsString()
  @MaxLength(100)
  providerName: string;

  @ApiProperty({ enum: ['SUCCESS', 'FAILED', 'TIMEOUT'] })
  @IsEnum(['SUCCESS', 'FAILED', 'TIMEOUT'])
  status: 'SUCCESS' | 'FAILED' | 'TIMEOUT';

  @ApiProperty({ example: 1932.96 })
  @IsNumber()
  @Min(0)
  exchangeRate: number;

  @ApiProperty({ example: 3.34 })
  @IsNumber()
  @Min(0)
  fee: number;

  @ApiProperty({ example: 960023.91 })
  @IsNumber()
  @Min(0)
  receiveAmount: number;

  @ApiPropertyOptional({ example: 'Within 2 hours' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  deliveryTime?: string;

  @ApiPropertyOptional({ example: 'BANK_TRANSFER' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  paymentMethod?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isBestValue?: boolean;
}

export class SaveComparisonDto {
  @ApiProperty({ example: 500 })
  @IsNumber()
  @Min(1)
  @Max(10_000_000)
  sendAmount: number;

  @ApiProperty({ example: 'GBP' })
  @Matches(CURRENCY_CODE, { message: 'sendCurrency must be a 3-letter ISO code' })
  sendCurrency: string;

  @ApiProperty({ example: 'NGN' })
  @Matches(CURRENCY_CODE, { message: 'receiveCurrency must be a 3-letter ISO code' })
  receiveCurrency: string;

  @ApiPropertyOptional({ enum: Priority, default: Priority.MOST_RECEIVED })
  @IsOptional()
  @IsEnum(Priority)
  priority?: Priority;

  @ApiProperty({ type: [SavedQuoteDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => SavedQuoteDto)
  results: SavedQuoteDto[];
}
