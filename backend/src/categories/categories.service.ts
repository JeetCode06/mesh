import {
  Injectable,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Category } from './entities/category.entity';
import { CreateCategoryDto } from './dto/create-category.dto';

@Injectable()
export class CategoriesService {
  constructor(
    @InjectRepository(Category)
    private readonly categoryRepo: Repository<Category>,
  ) {}

  // accept collegeId and auto-populate on create
  async create(dto: CreateCategoryDto, collegeId?: string): Promise<Category> {
    try {
      const category = this.categoryRepo.create({
        ...dto,
        ...(collegeId ? { college_id: collegeId } : {}),
      });
      return await this.categoryRepo.save(category);
    } catch (error: any) {
      if (error.code === '23505') {
        throw new ConflictException('Category already exists');
      }
      throw error;
    }
  }

  // accept collegeId to scope results
  findAll(collegeId?: string): Promise<Category[]> {
    const where: any = {};
    if (collegeId) where.college_id = collegeId;
    return this.categoryRepo.find({ where });
  }

  async findOne(id: string): Promise<Category> {
    const cat = await this.categoryRepo.findOne({ where: { id } });
    if (!cat) throw new NotFoundException('Category not found');
    return cat;
  }

  async update(id: string, dto: Partial<CreateCategoryDto>): Promise<Category> {
    const cat = await this.findOne(id);
    Object.assign(cat, dto);
    return this.categoryRepo.save(cat);
  }

  async remove(id: string): Promise<void> {
    const cat = await this.findOne(id);
    await this.categoryRepo.softDelete(id);
  }
}
