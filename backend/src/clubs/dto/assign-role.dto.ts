import { IsEnum } from 'class-validator';
import { MembershipRole } from '../entities/club-membership.entity';

export class AssignRoleDto {
  @IsEnum(MembershipRole)
  role: MembershipRole;
}
