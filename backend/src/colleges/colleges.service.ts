import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { College } from './entities/college.entity';
import { CreateCollegeDto } from './dto/create-college.dto';
import { UpdateCollegeDto } from './dto/update-college.dto';

@Injectable()
export class CollegesService {
  constructor(
    @InjectRepository(College)
    private readonly collegeRepo: Repository<College>,
  ) {}

  async create(dto: CreateCollegeDto): Promise<College> {
    // Prevent public domain suffixes (gmail.com, outlook.com, etc.)
    const publicDomains = [
      'gmail.com',
      'outlook.com',
      'yahoo.com',
      'hotmail.com',
      'aol.com',
      'protonmail.com',
      'icloud.com',
      'mail.com',
    ];
    const domainLower = dto.domain_suffix.toLowerCase().trim();
    if (publicDomains.includes(domainLower)) {
      throw new BadRequestException(
        "College domain cannot be a public email provider. Use your institution's domain (e.g., college.ac.in)",
      );
    }

    // Validate domain format (basic check)
    if (!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(domainLower)) {
      throw new BadRequestException(
        'College domain must be a valid domain name (e.g., college.ac.in)',
      );
    }

    try {
      const college = this.collegeRepo.create(dto);
      return await this.collegeRepo.save(college);
    } catch (error: any) {
      if (error.code === '23505') {
        throw new ConflictException('A college with this name already exists');
      }
      throw error;
    }
  }

  async findAll(page: number = 1, limit: number = 20) {
    const skip = (page - 1) * limit;
    const [data, total] = await this.collegeRepo.findAndCount({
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

  async findOne(id: string): Promise<College> {
    const college = await this.collegeRepo.findOne({ where: { id } });
    if (!college) throw new NotFoundException(`College ${id} not found`);
    return college;
  }

  // strip domain_suffix from update DTO to prevent domain hijacking
  async update(id: string, dto: UpdateCollegeDto): Promise<College> {
    const college = await this.findOne(id);
    const { domain_suffix, ...safeDto } = dto as any;
    Object.assign(college, safeDto);
    return this.collegeRepo.save(college);
  }

  // Use soft-delete instead of hard-delete to prevent cascading deletion of students/registrations
  async remove(id: string): Promise<void> {
    const college = await this.findOne(id);
    // Soft delete preserves data for audit trail and prevents cascade deletes of 5K+ students
    await this.collegeRepo.softDelete(id);
  }

  async findByDomain(domain: string): Promise<College | null> {
    return this.collegeRepo.findOne({ where: { domain_suffix: domain } });
  }
}
