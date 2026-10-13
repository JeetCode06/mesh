import { ApiProperty } from '@nestjs/swagger';
import { IsJWT, MaxLength } from 'class-validator';

export class GoogleSignInDto {
  @ApiProperty({
    description:
      'The ID token (credential) returned by Google Identity Services',
  })
  @IsJWT()
  @MaxLength(4096)
  credential!: string;
}
