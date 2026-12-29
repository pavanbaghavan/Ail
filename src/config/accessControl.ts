import { UserAccount, UserRole } from '../types';

export type AccessOverrideMode = 'allow' | 'deny' | 'default';

export interface ModuleAccessDefinition {
  key: string;
  label: string;
  category: 'Operations';
  desc: string;
}

export interface PermissionDefinition {
  key: string;
  label: string;
  category: 'Operations';
  desc: string;
}

// Only active Operations modules are shown in Users & Permissions
export const ALL_MODULES_CATALOG: ModuleAccessDefinition[] = [
  {
    key: 'overview',
    label: 'Department Overview',
    category: 'Operations',
    desc: 'View daily dashboard summary, equipment status, and pending requests',
  },
  {
    key: 'plant_master',
    label: 'Plant Master',
    category: 'Operations',
    desc: 'View and manage machines, sheds, production lines, and camera models',
  },
  {
    key: 'requests',
    label: 'Material Requests',
    category: 'Operations',
    desc: 'Raise, review, approve, and issue spare part & material requests',
  },
  {
    key: 'inventory',
    label: 'Store & Inventory',
    category: 'Operations',
    desc: 'View spare parts stock balances, receipts, issuances, and stock adjustments',
  },
];

// Only active Operations permissions are shown in Users & Permissions
export const ALL_PERMISSIONS_CATALOG: PermissionDefinition[] = [
  {
    key: 'MANAGE_EQUIPMENT',
    label: 'Manage Plant Master',
    category: 'Operations',
    desc: 'Add, edit, or delete machines, sheds, production lines, and camera models',
  },
  {
    key: 'CREATE_REQUEST',
    label: 'Raise Material Requests',
    category: 'Operations',
    desc: 'Create new Normal or Critical material/spare requisitions for production lines',
  },
  {
    key: 'STORE_REVIEW_REQUEST',
    label: 'Store Review Requests',
    category: 'Operations',
    desc: 'Verify store availability and approve/forward incoming material requests',
  },
  {
    key: 'EQUIPMENT_INCHARGE_APPROVAL',
    label: 'Incharge Critical Approval',
    category: 'Operations',
    desc: 'Approve or reject critical material requests at Equipment Incharge level',
  },
  {
    key: 'MANAGER_APPROVAL',
    label: 'Manager Final Request Signoff',
    category: 'Operations',
    desc: 'Grant final management approval for critical material requisitions',
  },
  {
    key: 'ISSUE_MATERIAL',
    label: 'Issue Store Material',
    category: 'Operations',
    desc: 'Deduct inventory stock and complete physical handover of approved items',
  },
  {
    key: 'MANAGE_INVENTORY',
    label: 'Manage Inventory & Imports',
    category: 'Operations',
    desc: 'Add new spare part codes and import dated store stock transaction sheets',
  },
  {
    key: 'ADJUST_STOCK',
    label: 'Manual Stock Adjustments',
    category: 'Operations',
    desc: 'Directly increase or decrease physical rack stock quantities with audit reason',
  },
];

export const ALL_MODULE_KEYS = ALL_MODULES_CATALOG.map((m) => m.key);
export const ALL_PERMISSION_KEYS = ALL_PERMISSIONS_CATALOG.map((p) => p.key);

export const getRoleDefaultPermissions = (role: UserRole): string[] => {
  switch (role) {
    case 'Super Admin':
      return [...ALL_PERMISSION_KEYS, 'USER_CRUD', 'ADMIN_SETTINGS'];

    case 'Engineer':
      return [
        'MANAGE_EQUIPMENT',
        'CREATE_REQUEST',
        'ISSUE_MATERIAL',
        'MANAGE_INVENTORY',
        'USER_CRUD',
      ];

    case 'Equipment Incharge':
      return [
        'MANAGE_EQUIPMENT',
        'CREATE_REQUEST',
        'EQUIPMENT_INCHARGE_APPROVAL',
        'MANAGER_APPROVAL',
        'ISSUE_MATERIAL',
        'MANAGE_INVENTORY',
      ];

    case 'Area Incharge':
      return ['CREATE_REQUEST'];

    case 'Line Leader':
      return ['CREATE_REQUEST'];

    case 'Line Engineer':
      return ['CREATE_REQUEST'];

    case 'Store Keeper':
      return [
        'STORE_REVIEW_REQUEST',
        'ISSUE_MATERIAL',
        'MANAGE_INVENTORY',
        'ADJUST_STOCK',
      ];

    default:
      return [];
  }
};

export const getRoleDefaultModules = (role: UserRole): string[] => {
  switch (role) {
    case 'Super Admin':
      return [...ALL_MODULE_KEYS, 'user_mgmt', 'audit_log', 'admin_settings'];

    case 'Engineer':
      return [
        'overview',
        'plant_master',
        'requests',
        'inventory',
        'user_mgmt',
        'audit_log',
      ];

    case 'Equipment Incharge':
      return [
        'overview',
        'plant_master',
        'requests',
        'inventory',
        'audit_log',
      ];

    case 'Area Incharge':
      return ['overview', 'plant_master', 'requests'];

    case 'Line Leader':
      return ['overview', 'requests'];

    case 'Line Engineer':
      return ['overview', 'requests'];

    case 'Store Keeper':
      return ['overview', 'requests', 'inventory'];

    default:
      return ['overview'];
  }
};

// Map custom granted feature permissions that imply module visibility (unless explicitly denied)
const PERMISSION_UNLOCKED_MODULES: Record<string, string[]> = {
  MANAGE_EQUIPMENT: ['plant_master'],
  MANAGE_INVENTORY: ['inventory'],
  ADJUST_STOCK: ['inventory'],
  USER_CRUD: ['user_mgmt'],
  ADMIN_SETTINGS: ['admin_settings'],
};

export const getPermissionOverrideState = (
  user: UserAccount,
  permissionKey: string
): AccessOverrideMode => {
  if (user.revokedPermissions?.includes(permissionKey)) return 'deny';
  if (user.customPermissions?.includes(permissionKey)) return 'allow';
  return 'default';
};

export const getModuleOverrideState = (
  user: UserAccount,
  moduleKey: string
): AccessOverrideMode => {
  if (user.deniedModules?.includes(moduleKey)) return 'deny';
  if (user.allowedModules?.includes(moduleKey)) return 'allow';
  return 'default';
};

export const checkUserPermission = (
  user: UserAccount,
  permissionKey: string,
  targetEntity?: any
): boolean => {
  // 1. Explicit Denial always wins
  if (user.revokedPermissions?.includes(permissionKey)) {
    return false;
  }

  // Self-approval guard for non-Super-Admin requests
  if (
    (permissionKey === 'EQUIPMENT_INCHARGE_APPROVAL' || permissionKey === 'MANAGER_APPROVAL') &&
    user.role !== 'Super Admin' &&
    targetEntity &&
    targetEntity.requesterId === user.id
  ) {
    return false;
  }

  // 2. Explicit Grant
  if (user.customPermissions?.includes(permissionKey)) {
    return true;
  }

  // 3. Super Admin default
  if (user.role === 'Super Admin') {
    return true;
  }

  // 4. Role default
  return getRoleDefaultPermissions(user.role).includes(permissionKey);
};

export const checkUserModuleAccess = (user: UserAccount, moduleKey: string): boolean => {
  // 1. Explicit Module Deny always wins
  if (user.deniedModules?.includes(moduleKey)) {
    return false;
  }

  // 2. Explicit Module Allow always grants
  if (user.allowedModules?.includes(moduleKey)) {
    return true;
  }

  // 3. Super Admin default
  if (user.role === 'Super Admin') {
    return true;
  }

  // 4. Check if any explicitly granted custom permission unlocks this module
  const customPerms = user.customPermissions || [];
  for (const perm of customPerms) {
    if (user.revokedPermissions?.includes(perm)) continue;
    const unlocked = PERMISSION_UNLOCKED_MODULES[perm];
    if (unlocked && unlocked.includes(moduleKey)) {
      return true;
    }
  }

  // 5. Role default
  return getRoleDefaultModules(user.role).includes(moduleKey);
};

export const canManageAllUserAccess = (user: UserAccount): boolean => {
  if (user.role === 'Super Admin' || user.role === 'Engineer') {
    return !user.revokedPermissions?.includes('USER_CRUD');
  }
  return checkUserPermission(user, 'USER_CRUD');
};

/**
 * Retained for compatibility with AppContext.tsx.
 */
export const canGrantEditAnyAttendance = (user: UserAccount): boolean => {
  return user.role === 'Engineer' || user.role === 'Super Admin';
};
