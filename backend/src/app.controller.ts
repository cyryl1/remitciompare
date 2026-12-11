import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AppService } from './app.service';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get()
  getHello(): string {
    return this.appService.getHello();
  }

  @Get(['api', 'api/health'])
  @ApiTags('health')
  @ApiOperation({ summary: 'Health check (API and database)' })
  @ApiResponse({ status: 200, description: 'API and database are up' })
  @ApiResponse({ status: 503, description: 'Database is unreachable' })
  getHealth() {
    return this.appService.getHealth();
  }
}
