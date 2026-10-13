import { UserRole } from '../../users/entities/user.entity';

export function isAdminOrAbove(role: UserRole): boolean {
  return role === UserRole.ADMIN || role === UserRole.SUPERADMIN;
}
