import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { InboxItem } from './entities/inbox-item.entity';
import { InboxService } from './inbox.service';
import { InboxController } from './inbox.controller';
import { UsersModule } from '../users/users.module';
import { FirebaseModule } from '../firebase/firebase.module';

@Global()
@Module({
  imports: [TypeOrmModule.forFeature([InboxItem]), UsersModule, FirebaseModule],
  controllers: [InboxController],
  providers: [InboxService],
  exports: [InboxService],
})
export class InboxModule {}
