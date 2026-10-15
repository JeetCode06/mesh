import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { InboxItem } from './entities/inbox-item.entity';
import { InboxService } from './inbox.service';
import { InboxController } from './inbox.controller';
import { PushModule } from '../push/push.module';

@Global()
@Module({
  imports: [TypeOrmModule.forFeature([InboxItem]), PushModule],
  controllers: [InboxController],
  providers: [InboxService],
  exports: [InboxService],
})
export class InboxModule {}
