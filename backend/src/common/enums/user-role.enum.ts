// Re-export alias. The canonical UserRole definition lives in user.entity.ts;
// this path exists so consumers can import the role enum without depending on
// the users entity module directly.
export { UserRole } from '../../users/entities/user.entity';
