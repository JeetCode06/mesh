import { UserRole } from '../../users/entities/user.entity';

declare global {
  namespace Express {
    interface User {
      id: string;
      email: string;
      role: UserRole;
      collegeId: string | null; // null only for SUPERADMIN
      plan: string | null; // populated once college_subscriptions exists
      twofaVerified: boolean;
    }
  }
}

export {};
