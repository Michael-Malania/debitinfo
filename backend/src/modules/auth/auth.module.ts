import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { WorkScheduleService } from './work-schedule.service';
import { JwtStrategy } from './strategies/jwt.strategy';
import { RsGeModule } from '@/modules/rsge/rsge.module';

@Module({
  imports: [
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      useFactory: async (configService: ConfigService) => ({
        secret: configService.get<string>('JWT_ACCESS_SECRET', 'debitinfo-super-secret-access-token-key-2024'),
        signOptions: {
          expiresIn: configService.get<string>('JWT_ACCESS_EXPIRES_IN', '15m'),
        },
      }),
      inject: [ConfigService],
    }),
    RsGeModule,
  ],
  controllers: [AuthController],
  providers: [AuthService, WorkScheduleService, JwtStrategy],
  exports: [AuthService, WorkScheduleService, JwtStrategy, PassportModule],
})
export class AuthModule {}
