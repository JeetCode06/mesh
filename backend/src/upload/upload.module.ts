import { Module } from '@nestjs/common';
import { UploadService } from './upload.service';
import { UploadController } from './upload.controller';
import { FilesController } from './files.controller';

@Module({
  controllers: [UploadController, FilesController],
  providers: [UploadService],
  exports: [UploadService],
})
export class UploadModule {}
