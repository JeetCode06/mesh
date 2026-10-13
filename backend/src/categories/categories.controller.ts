import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  ParseUUIDPipe,
  ForbiddenException,
  Req,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { CategoriesService } from './categories.service';
import { CreateCategoryDto } from './dto/create-category.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard';
import { isAdminOrAbove } from '../common/utils/role-check.util';
import { UserRole } from '../users/entities/user.entity';

@ApiTags('Categories')
@Controller('categories')
export class CategoriesController {
  constructor(private readonly categoriesService: CategoriesService) {}

  // scope by college — use JWT collegeId or query param for SUPERADMIN
  @Get()
  @UseGuards(OptionalJwtAuthGuard)
  findAll(@Req() req: Request, @Query('college_id') collegeIdParam?: string) {
    const user = req.user;
    const collegeId =
      user?.role === UserRole.SUPERADMIN
        ? collegeIdParam
        : (user?.collegeId ?? collegeIdParam);
    return this.categoriesService.findAll(collegeId);
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.categoriesService.findOne(id);
  }

  // pass collegeId from JWT to auto-populate on create
  // rate limit category creation to prevent spam
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post()
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  create(@Body() dto: CreateCategoryDto, @Req() req: Request) {
    if (!isAdminOrAbove(req.user!.role)) {
      throw new ForbiddenException('Only admins can create categories');
    }
    return this.categoriesService.create(dto, req.user!.collegeId as string);
  }

  // rate limit category updates to prevent spam
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Patch(':id')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: Partial<CreateCategoryDto>,
    @Req() req: Request,
  ) {
    if (!isAdminOrAbove(req.user!.role)) {
      throw new ForbiddenException('Only admins can update categories');
    }
    return this.categoriesService.update(id, dto);
  }

  // rate limit category deletion to prevent spam
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Delete(':id')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  remove(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    if (!isAdminOrAbove(req.user!.role)) {
      throw new ForbiddenException('Only admins can delete categories');
    }
    return this.categoriesService.remove(id);
  }
}
