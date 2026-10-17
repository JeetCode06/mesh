import {
  Controller,
  Get,
  Body,
  Patch,
  Post,
  Param,
  Delete,
  UseGuards,
  Req,
  ParseUUIDPipe,
  ForbiddenException,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import type { Request } from 'express';
import { UsersService } from './users.service';
import { UpdateUserDto } from './dto/update-user.dto';
import { OnboardDto } from './dto/onboard.dto';
import { AcceptTermsDto } from './dto/accept-terms.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AccountDataService } from './account-data';

@ApiTags('Users')
@ApiBearerAuth()
@Controller('users')
@UseGuards(JwtAuthGuard)
export class UsersController {
  constructor(
    private readonly usersService: UsersService,
    private readonly accountData: AccountDataService,
  ) {}

  @Get('me/export')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'A copy of everything Mesh holds about you' })
  exportMine(@Req() req: Request) {
    return this.accountData.export(req.user!.id);
  }

  @Post('me/accept-terms')
  @ApiOperation({ summary: 'Agree to the current terms and privacy policy' })
  acceptTerms(@Req() req: Request, @Body() dto: AcceptTermsDto) {
    return this.usersService.acceptTerms(req.user!.id, dto.version);
  }

  @Delete('me')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Delete your account: your details are erased, sign-ins end',
  })
  async deleteMine(@Req() req: Request) {
    await this.accountData.delete(req.user!.id);
    return { deleted: true };
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    if (req.user!.id !== id) {
      throw new ForbiddenException('You can only view your own profile');
    }
    return this.usersService.findOne(id);
  }

  @Patch('me/onboard')
  onboard(@Req() req: Request, @Body() dto: OnboardDto) {
    return this.usersService.onboard(req.user!.id, dto);
  }

  // rate limit profile updates to prevent spam
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateUserDto: UpdateUserDto,
    @Req() req: Request,
  ) {
    if (req.user!.id !== id) {
      throw new ForbiddenException('You can only update your own profile');
    }
    return this.usersService.update(id, updateUserDto);
  }

  // rate limit account deletion to prevent spam
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Delete(':id')
  remove(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    if (req.user!.id !== id) {
      throw new ForbiddenException('You can only delete your own account');
    }
    return this.accountData.delete(id);
  }
}
