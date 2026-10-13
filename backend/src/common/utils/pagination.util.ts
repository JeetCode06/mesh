import { IsOptional, IsInt, Min, Max, IsString, IsIn } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  SelectQueryBuilder,
  Repository,
  FindManyOptions,
  ObjectLiteral,
} from 'typeorm';

/**
 * Shared pagination query DTO — extend or use directly in any controller.
 *
 * Usage in controller:
 *   @Query() query: PaginationQueryDto
 */
export class PaginationQueryDto {
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;

  @ApiPropertyOptional({ description: 'Column name to sort by' })
  @IsOptional()
  @IsString()
  sortBy?: string;

  @ApiPropertyOptional({ enum: ['ASC', 'DESC'], default: 'DESC' })
  @IsOptional()
  @IsIn(['ASC', 'DESC'])
  sortOrder?: 'ASC' | 'DESC' = 'DESC';
}

/**
 * Standard paginated response shape.
 */
export interface PaginatedResult<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

function buildResult<T>(
  data: T[],
  total: number,
  page: number,
  limit: number,
): PaginatedResult<T> {
  const totalPages = Math.ceil(total / limit);
  return {
    data,
    total,
    page,
    limit,
    totalPages,
    hasNextPage: page < totalPages,
    hasPreviousPage: page > 1,
  };
}

/**
 * Apply pagination to a TypeORM SelectQueryBuilder.
 */
export async function paginateQueryBuilder<T extends ObjectLiteral>(
  qb: SelectQueryBuilder<T>,
  page = 1,
  limit = 20,
): Promise<PaginatedResult<T>> {
  const safePage = Math.max(1, page);
  const safeLimit = Math.max(1, Math.min(100, limit));

  const [data, total] = await qb
    .skip((safePage - 1) * safeLimit)
    .take(safeLimit)
    .getManyAndCount();

  return buildResult(data, total, safePage, safeLimit);
}

/**
 * Apply pagination to a TypeORM Repository.find() call.
 */
export async function paginateRepository<T extends ObjectLiteral>(
  repo: Repository<T>,
  options: FindManyOptions<T>,
  page = 1,
  limit = 20,
): Promise<PaginatedResult<T>> {
  const safePage = Math.max(1, page);
  const safeLimit = Math.max(1, Math.min(100, limit));

  const [data, total] = await repo.findAndCount({
    ...options,
    skip: (safePage - 1) * safeLimit,
    take: safeLimit,
  });

  return buildResult(data, total, safePage, safeLimit);
}
