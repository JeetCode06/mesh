import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { UsersModule } from '../users/users.module';
import { CollegesModule } from '../colleges/colleges.module';
import { EmailModule } from '../email/email.module';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule } from '@nestjs/config';
import { PassportModule } from '@nestjs/passport';
import { JwtStrategy } from './jwt.strategy';
import { RefreshTokenStrategy } from './strategies/refresh-token.strategy';
import { PendingVerificationStrategy } from './strategies/pending-verification.strategy';
import { VerificationToken } from './entities/verification-token.entity';
import { PasswordResetToken } from './entities/password-reset-token.entity';
import { PasswordHistory } from './entities/password-history.entity';
import { AuditModule } from '../audit/audit.module';
import { TotpSecret } from './entities/totp-secret.entity';
import { TotpService } from './totp.service';
import { TempTokenGuard } from './guards/temp-token.guard';
import { CryptoUtil } from '../common/utils/crypto.util';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      VerificationToken,
      PasswordResetToken,
      PasswordHistory,
      TotpSecret,
    ]),
    UsersModule,
    CollegesModule,
    EmailModule,
    PassportModule,
    JwtModule.register({}),
    ConfigModule,
    AuditModule,
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    JwtStrategy,
    RefreshTokenStrategy,
    PendingVerificationStrategy,
    TotpService,
    TempTokenGuard,
    CryptoUtil,
  ],
  exports: [AuthService],
})
export class AuthModule {}
