import {
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Patch,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { UpdateCollegeDto } from './dto/update-college.dto';
import { InjectRepository } from '@nestjs/typeorm';
import { ILike, Repository } from 'typeorm';
import { College } from './entities/college.entity';
import { CollegesService } from './colleges.service';

/** What anyone may see about a college. */
function publicCollege(c: College) {
  return {
    id: c.id,
    slug: c.slug,
    name: c.name,
    short_name: c.short_name,
    city: c.city,
    state: c.state,
    location: c.location,
    logo_url: c.logo_url,
    is_verified: c.is_verified,
  };
}

@ApiTags('Colleges')
@Controller('colleges')
export class CollegesController {
  constructor(
    private readonly colleges: CollegesService,
    @InjectRepository(College) private readonly repo: Repository<College>,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Colleges on this Mesh, optionally by name' })
  async list(@Query('q') q?: string, @Query('limit') limit?: string) {
    const term = q?.trim().slice(0, 80);
    const rows = await this.repo.find({
      where: term
        ? [{ name: ILike(`%${term}%`) }, { short_name: ILike(`%${term}%`) }]
        : {},
      order: { is_verified: 'DESC', name: 'ASC' },
      take: Math.min(Math.max(Number(limit) || 50, 1), 100),
    });
    return rows.map(publicCollege);
  }

  @Patch(':slug')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Fix the details of a college you added (until it is verified)',
  })
  async update(
    @Param('slug') slug: string,
    @Body() dto: UpdateCollegeDto,
    @Req() req: Request,
  ) {
    const college = await this.colleges.bySlug(slug);
    if (!college) throw new NotFoundException('College not found');
    await this.colleges.updateDetails(college.id, dto, {
      userId: req.user!.id,
      isOperator: false,
    });
    return publicCollege((await this.colleges.bySlug(slug))!);
  }

  @Get(':slug')
  @ApiOperation({ summary: 'One college' })
  async one(@Param('slug') slug: string) {
    const college = await this.colleges.bySlug(slug);
    if (!college) throw new NotFoundException('College not found');
    return publicCollege(college);
  }
}
