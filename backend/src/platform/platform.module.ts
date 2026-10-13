import { Module, forwardRef } from '@nestjs/common';
import { PlatformController } from './platform.controller';
import { PlatformService } from './platform.service';
import { CollegesModule } from '../colleges/colleges.module';
import { UsersModule } from '../users/users.module';
import { BillingModule } from '../billing/billing.module';
import { AuthModule } from '../auth/auth.module';
import { SystemConfigModule } from '../system-config/system-config.module';

@Module({
  imports: [
    CollegesModule,
    UsersModule,
    BillingModule,
    SystemConfigModule,
    forwardRef(() => AuthModule),
  ],
  controllers: [PlatformController],
  providers: [PlatformService],
})
export class PlatformModule {}
