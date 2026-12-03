import { Module } from '@nestjs/common';
import { OpsService } from './ops.service';
import { OpsController } from './ops.controller';
import { MailService } from './mail.service';
import { PrismaModule } from '../../prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  controllers: [OpsController],
  providers: [OpsService, MailService],
  exports: [OpsService, MailService],
})
export class OpsModule {}
