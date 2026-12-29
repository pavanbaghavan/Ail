import { MaterialRequest, UserAccount } from '../types';

/**
 * Checks whether a user belongs to the Equipment (EQ) department
 * (e.g., "Equipment", "EQ", "Equipment Engineering", "Equipment Line Support",
 * "Central Equipment Store") and is authorized to view Material Requests.
 *
 * Users outside the Equipment (EQ) department (Production, Final Assembly,
 * Quality, Process, IE, TRC, etc.) cannot view submitted Material Requests.
 */
export const isEqDepartmentUser = (
  user?: Pick<UserAccount, 'department' | 'role'> | null
): boolean => {
  if (!user) return false;
  if (user.role === 'Super Admin') return true;
  const dept = (user.department || '').trim().toLowerCase();
  if (!dept) return false;
  return (
    dept === 'equipment' ||
    dept === 'eq' ||
    dept.startsWith('equipment ') ||
    dept.startsWith('eq ') ||
    dept.includes('equipment') ||
    /\beq\b/.test(dept)
  );
};

/**
 * Filters Material Requests according to strict EQ-only visibility policy:
 * - Only Equipment (EQ) Department users (and Super Admin) can view Material Requests.
 * - All other departments cannot view any requests (returns empty array).
 */
export const filterVisibleMaterialRequests = (
  requests: MaterialRequest[],
  user?: UserAccount | null
): MaterialRequest[] => {
  if (!user) return [];
  return isEqDepartmentUser(user) ? requests : [];
};
