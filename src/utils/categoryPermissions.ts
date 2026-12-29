import { CategoryApprovalPolicy, RequestPriority } from '../types';

export interface PolicyMeta {
  policy: CategoryApprovalPolicy;
  shortLabel: string;
  fullLabel: string;
  description: string;
  badgeClass: string;
  defaultPriority: RequestPriority;
  priorityLabel: string;
}

/**
 * Automatically maps an effective category approval permission policy
 * (and optional Consumables permission toggle) to the corresponding RequestPriority:
 * - Mandatory EQ Manager Permission -> 'Critical'
 * - Optional (Consumables) -> 'Critical' when permission requested, else 'Normal'
 * - No Permission Needed -> 'Normal'
 */
export const resolvePriorityForPolicy = (
  policy: CategoryApprovalPolicy,
  optionalPermissionRequested?: boolean
): RequestPriority => {
  if (policy === 'mandatory') return 'Critical';
  if (policy === 'optional') return optionalPermissionRequested ? 'Critical' : 'Normal';
  return 'Normal';
};

/**
 * Normalizes a category name (handles common spelling variations & spacing)
 * and resolves the default Equipment Manager permission policy.
 *
 * Rules:
 * - ASSET -> Mandatory (EQ Manager permission required)
 * - GENERAL SPARE / GENRAL SPARE -> Mandatory
 * - MACHINE SPARE -> Mandatory
 * - TESTING BOARD -> Mandatory
 * - TOOLS AND ACCESSORIES / TOOLS AND ACCESOROIES / TOOLS ANDACCESORIES -> Mandatory
 * - CONSUMABLES -> Optional (some replacement parts may need permission, not mandatory)
 * - JIG -> Not Required (No need)
 * - STATIONARY / STATIONRY / STATIONERY -> Not Required (No need)
 */
export const normalizeCategoryKey = (name: string): string =>
  (name || '').trim().toUpperCase().replace(/\s+/g, ' ');

export const getDefaultCategoryPolicy = (categoryName: string): CategoryApprovalPolicy => {
  const norm = normalizeCategoryKey(categoryName);
  const compact = norm.replace(/[^A-Z0-9]/g, '');

  if (!compact) return 'none';

  // No permission needed
  if (
    compact === 'JIG' ||
    compact.startsWith('JIG') ||
    compact.includes('STATIONAR') ||
    compact.includes('STATIONR') ||
    compact.includes('STATIONER')
  ) {
    return 'none';
  }

  // Optional permission (Consumables — replacement parts can optionally request permission, not mandatory)
  if (compact.includes('CONSUMABLE')) {
    return 'optional';
  }

  // Mandatory EQ Manager permission
  if (
    compact === 'ASSET' ||
    compact.includes('ASSET') ||
    compact.includes('GENERALSPARE') ||
    compact.includes('GENRALSPARE') ||
    compact.includes('MACHINESPARE') ||
    compact.includes('TESTINGBOARD') ||
    compact.includes('TESTBOARD') ||
    compact.includes('TOOLSANDACCES') ||
    compact.includes('TOOLSACCES') ||
    compact.startsWith('TOOLS')
  ) {
    return 'mandatory';
  }

  return 'none';
};

/**
 * Resolves the effective permission policy for a category, honoring any explicit
 * override configured by the user in Manage Store Categories first.
 */
export const resolveCategoryPolicy = (
  categoryName: string,
  overrides: Record<string, CategoryApprovalPolicy> = {}
): CategoryApprovalPolicy => {
  const norm = normalizeCategoryKey(categoryName);
  if (!norm) return 'none';

  // Check exact or case-insensitive override
  if (overrides[categoryName]) return overrides[categoryName];
  if (overrides[norm]) return overrides[norm];

  for (const [k, v] of Object.entries(overrides)) {
    if (normalizeCategoryKey(k) === norm) {
      return v;
    }
  }

  return getDefaultCategoryPolicy(categoryName);
};

export const getPolicyMeta = (policy: CategoryApprovalPolicy): PolicyMeta => {
  switch (policy) {
    case 'mandatory':
      return {
        policy: 'mandatory',
        shortLabel: 'EQ Mgr Mandatory',
        fullLabel: 'EQ Manager Permission Mandatory',
        description: 'Requires Equipment Manager approval before store issuance. Priority auto-set to Critical.',
        badgeClass: 'bg-rose-500/15 text-rose-300 border border-rose-500/40',
        defaultPriority: 'Critical',
        priorityLabel: 'Auto: Critical',
      };
    case 'optional':
      return {
        policy: 'optional',
        shortLabel: 'Optional Permission',
        fullLabel: 'EQ Manager Permission Optional',
        description: 'Some replacement parts can request EQ Manager permission, but it is not mandatory. Priority is Normal (Critical if permission requested).',
        badgeClass: 'bg-amber-500/15 text-amber-300 border border-amber-500/40',
        defaultPriority: 'Normal',
        priorityLabel: 'Auto: Normal / Critical',
      };
    case 'none':
    default:
      return {
        policy: 'none',
        shortLabel: 'No Permission Needed',
        fullLabel: 'No EQ Manager Permission Needed',
        description: 'Can be approved and issued directly by Store without EQ Manager signoff. Priority auto-set to Normal.',
        badgeClass: 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/40',
        defaultPriority: 'Normal',
        priorityLabel: 'Auto: Normal',
      };
  }
};

export interface ItemsPolicyEvaluation {
  effectivePolicy: CategoryApprovalPolicy;
  mandatoryCategories: string[];
  optionalCategories: string[];
  noNeedCategories: string[];
}

export const evaluateCategoriesPolicy = (
  categories: string[],
  overrides: Record<string, CategoryApprovalPolicy> = {}
): ItemsPolicyEvaluation => {
  const mandatoryCategories: string[] = [];
  const optionalCategories: string[] = [];
  const noNeedCategories: string[] = [];

  const uniqueCats = Array.from(
    new Set(categories.map((c) => (c || '').trim()).filter(Boolean))
  );

  uniqueCats.forEach((cat) => {
    const policy = resolveCategoryPolicy(cat, overrides);
    if (policy === 'mandatory') mandatoryCategories.push(cat);
    else if (policy === 'optional') optionalCategories.push(cat);
    else noNeedCategories.push(cat);
  });

  const effectivePolicy: CategoryApprovalPolicy =
    mandatoryCategories.length > 0
      ? 'mandatory'
      : optionalCategories.length > 0
      ? 'optional'
      : 'none';

  return {
    effectivePolicy,
    mandatoryCategories,
    optionalCategories,
    noNeedCategories,
  };
};
