import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  Req,
  UseGuards,
  ParseUUIDPipe,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import type { Request } from 'express';
import { CollegesService } from './colleges.service';
import { CreateCollegeDto } from './dto/create-college.dto';
import { UpdateCollegeDto } from './dto/update-college.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { UserRole } from '../users/entities/user.entity';
import { isAdminOrAbove } from '../common/utils/role-check.util';

@ApiTags('Colleges')
@Controller('colleges')
export class CollegesController {
  constructor(private readonly collegesService: CollegesService) {}

  @Get()
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  findAll(
    @Req() req: Request,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    // restrict colleges listing to ADMIN+ (prevents domain_suffix enumeration)
    if (!isAdminOrAbove(req.user!.role)) {
      throw new ForbiddenException('Colleges list is admin-only');
    }

    // cap colleges list limit to prevent timeout attacks
    const parsedLimit = limit ? parseInt(limit, 10) : 20;
    const safeLimit = Math.min(Math.max(1, parsedLimit), 100);

    return this.collegesService.findAll(Number(page) || 1, safeLimit);
  }

  @Get(':id')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  findOne(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    // only allow viewing own college or if SUPERADMIN
    const college = this.collegesService.findOne(id);
    if (!college) throw new NotFoundException('College not found');
    if (req.user!.collegeId !== id && req.user!.role !== UserRole.SUPERADMIN) {
      throw new ForbiddenException('Can only view your own college');
    }
    return college;
  }

  // Only SUPERADMIN can create colleges (M24: ADMIN should not create arbitrary colleges)
  // rate limit college creation to prevent spam
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post()
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  create(@Body() dto: CreateCollegeDto, @Req() req: Request) {
    if (req.user!.role !== UserRole.SUPERADMIN) {
      throw new ForbiddenException('Only SUPERADMIN can create colleges.');
    }
    return this.collegesService.create(dto);
  }

  // ADMIN can only update their own college
  // rate limit college updates to prevent spam
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Patch(':id')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCollegeDto,
    @Req() req: Request,
  ) {
    if (!isAdminOrAbove(req.user!.role)) {
      throw new ForbiddenException('Only admins can update colleges.');
    }
    // ADMIN can only update their own college
    if (req.user!.role === UserRole.ADMIN && req.user!.collegeId !== id) {
      throw new ForbiddenException('You can only update your own college.');
    }
    return this.collegesService.update(id, dto);
  }

  // only SUPERADMIN can delete colleges
  // rate limit college deletion to prevent spam
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Delete(':id')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  remove(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    if (req.user!.role !== UserRole.SUPERADMIN) {
      throw new ForbiddenException('Only SUPERADMIN can delete colleges.');
    }
    return this.collegesService.remove(id);
  }
}
