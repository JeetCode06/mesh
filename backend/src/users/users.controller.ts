import {
  Controller,
  Get,
  Body,
  Patch,
  Param,
  Delete,
  Query,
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
import { UpdateFcmTokenDto } from './dto/update-fcm-token.dto';
import { OnboardDto } from './dto/onboard.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { UserRole } from './entities/user.entity';
import { isAdminOrAbove } from '../common/utils/role-check.util';

@ApiTags('Users')
@ApiBearerAuth()
@Controller('users')
@UseGuards(JwtAuthGuard)
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  // scope findAll by college for non-SUPERADMIN admins; FA can filter their cohort
  // paginated
  @Get()
  findAll(
    @Req() req: Request,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('department') department?: string,
    @Query('batch_year') batchYear?: string,
    @Query('role') role?: string,
  ) {
    const isFa = req.user!.role === UserRole.FACULTY_ADVISOR;
    if (!isAdminOrAbove(req.user!.role) && !isFa) {
      throw new ForbiddenException('Admin or Faculty Advisor access required');
    }
    // cap user list limit to prevent large database scans
    const parsedLimit = limit ? parseInt(limit, 10) : 20;
    const safeLimit = Math.min(Math.max(1, parsedLimit), 500);

    const collegeId =
      req.user!.role === UserRole.SUPERADMIN
        ? undefined
        : (req.user!.collegeId as string);

    // FA can only list students, not other staff
    const effectiveRole = isFa
      ? UserRole.STUDENT
      : (role as UserRole | undefined);

    return this.usersService.findAll(
      collegeId,
      Number(page) || 1,
      safeLimit,
      department,
      batchYear ? parseInt(batchYear, 10) : undefined,
      effectiveRole,
    );
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    if (req.user!.id !== id && !isAdminOrAbove(req.user!.role)) {
      throw new ForbiddenException('You can only view your own profile');
    }
    return this.usersService.findOne(id);
  }

  @Patch('me/onboard')
  onboard(@Req() req: Request, @Body() dto: OnboardDto) {
    return this.usersService.onboard(req.user!.id, dto);
  }

  // PATCH /users/fcm-token must be declared BEFORE PATCH /users/:id
  // rate limit FCM token updates to prevent spam
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Patch('fcm-token')
  @ApiOperation({ summary: 'Update FCM device token for push notifications' })
  async updateFcmToken(
    @Req() req: Request,
    @Body() updateFcmTokenDto: UpdateFcmTokenDto,
  ) {
    return this.usersService.updateFcmToken(
      req.user!.id,
      updateFcmTokenDto.fcm_token,
    );
  }

  // rate limit profile updates to prevent spam
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateUserDto: UpdateUserDto,
    @Req() req: Request,
  ) {
    if (req.user!.id !== id && !isAdminOrAbove(req.user!.role)) {
      throw new ForbiddenException('You can only update your own profile');
    }
    return this.usersService.update(id, updateUserDto);
  }

  // rate limit account deletion to prevent spam
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Delete(':id')
  remove(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    if (req.user!.id !== id && !isAdminOrAbove(req.user!.role)) {
      throw new ForbiddenException('You can only delete your own account');
    }
    return this.usersService.remove(id);
  }
}
