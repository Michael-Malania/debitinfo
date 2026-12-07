import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { PrismaModule } from './prisma/prisma.module';
import { StorageModule } from './modules/storage/storage.module';
import { RsGeModule } from './modules/rsge/rsge.module';
import { AuthModule } from './modules/auth/auth.module';
import { ClaimsModule } from './modules/claims/claims.module';
import { AnalystModule } from './modules/analyst/analyst.module';
import { OpsModule } from './modules/ops/ops.module';
import { LegalModule } from './modules/legal/legal.module';
import { VisitsModule } from './modules/visits/visits.module';
import { CrmModule } from './modules/crm/crm.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { BonusesModule } from './modules/bonuses/bonuses.module';
import { CmsModule } from './modules/cms/cms.module';
import { ChatModule } from './modules/chat/chat.module';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { RolesGuard } from './common/guards/roles.guard';
import { WorkScheduleGuard } from './common/guards/work-schedule.guard';
import { MonitoringReadOnlyGuard } from './common/guards/monitoring-readonly.guard';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { TransformInterceptor } from './common/interceptors/transform.interceptor';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),
    PrismaModule,
    StorageModule,
    RsGeModule,
    AuthModule,
    ClaimsModule,
    AnalystModule,
    OpsModule,
    LegalModule,
    VisitsModule,
    CrmModule,
    PaymentsModule,
    BonusesModule,
    CmsModule,
    ChatModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: WorkScheduleGuard,
    },
    {
      provide: APP_GUARD,
      useClass: MonitoringReadOnlyGuard,
    },
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
    {
      provide: APP_FILTER,
      useClass: AllExceptionsFilter,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: TransformInterceptor,
    },
  ],
})
export class AppModule {}
