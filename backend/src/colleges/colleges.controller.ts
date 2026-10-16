import {
  Controller,
  Get,
  NotFoundException,
  Param,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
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

  @Get(':slug')
  @ApiOperation({ summary: 'One college' })
  async one(@Param('slug') slug: string) {
    const college = await this.colleges.bySlug(slug);
    if (!college) throw new NotFoundException('College not found');
    return publicCollege(college);
  }
}
