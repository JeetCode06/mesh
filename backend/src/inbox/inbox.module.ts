import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { InboxItem } from './entities/inbox-item.entity';
import { InboxService } from './inbox.service';
import { InboxController } from './inbox.controller';

@Global()
@Module({
  imports: [TypeOrmModule.forFeature([InboxItem])],
  controllers: [InboxController],
  providers: [InboxService],
  exports: [InboxService],
})
export class InboxModule {}
