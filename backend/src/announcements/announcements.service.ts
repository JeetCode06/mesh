import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Announcement } from './entities/announcement.entity';
import { CreateAnnouncementDto } from './dto/create-announcement.dto';

@Injectable()
export class AnnouncementsService {
  constructor(
    @InjectRepository(Announcement)
    private announcementRepo: Repository<Announcement>,
  ) {}

  // accept collegeId and auto-populate on create
  async create(
    dto: CreateAnnouncementDto,
    userId: string,
    collegeId?: string,
  ): Promise<Announcement> {
    const announcement = this.announcementRepo.create({
      ...dto,
      posted_by: userId,
      ...(collegeId ? { college_id: collegeId } : {}),
    });
    return this.announcementRepo.save(announcement);
  }

  // accept collegeId to scope results to the caller's college
  // add pagination support to prevent large result sets
  async findAll(
    clubId?: string,
    collegeId?: string,
    page: number = 1,
    limit: number = 20,
  ) {
    const where: any = {};
    if (clubId) where.club_id = clubId;
    if (collegeId) where.college_id = collegeId;

    const skip = (page - 1) * limit;
    const [data, total] = await this.announcementRepo.findAndCount({
      where,
      order: { created_at: 'DESC' },
      relations: ['author', 'club'],
      skip,
      take: limit,
    });

    return {
      data,
      total,
      page,
      totalPages: Math.ceil(total / limit),
    };
  }

  async findOne(id: string): Promise<Announcement> {
    const a = await this.announcementRepo.findOne({
      where: { id },
      relations: ['author', 'club'],
    });
    if (!a) throw new NotFoundException('Announcement not found');
    return a;
  }

  async remove(id: string): Promise<void> {
    await this.announcementRepo.softDelete(id);
  }

  // update method for PATCH endpoint
  async update(
    id: string,
    dto: Partial<CreateAnnouncementDto>,
  ): Promise<Announcement> {
    const announcement = await this.findOne(id);
    Object.assign(announcement, dto);
    return this.announcementRepo.save(announcement);
  }
}
