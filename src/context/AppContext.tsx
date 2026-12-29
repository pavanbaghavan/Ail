import React, { createContext, useContext, useState, useEffect } from 'react';
import {
  UserAccount,
  UserRole,
  MaterialRequest,
  RequestPriority,
  AttendanceRecord,
  AttendanceScanSlot,
  AttendanceStatus,
  AttendanceCorrectionRequest,
  LeaveApplication,
  DowntimeRecord,
  RCACase,
  Workorder,
  InventoryItem,
  StockMasterExcelRow,
  StockTransaction,
  AuditLogEntry,
  SystemConfig,
  ShiftType,
  PlantShed,
  EquipmentMaster,
  PMLogEntry,
  CameraModelMaster,
  SerialSheetEntry,
  UploadedExcelSheet,
  EmployeeMember,
  MESStationGuide,
  CategoryApprovalPolicy,
} from '../types';
import {
  INITIAL_SYSTEM_CONFIG,
  INITIAL_USERS,
  INITIAL_INVENTORY,
  INITIAL_REQUESTS,
  INITIAL_DOWNTIME_RECORDS,
  INITIAL_RCA_CASES,
  INITIAL_WORKORDERS,
  INITIAL_ATTENDANCE_RECORDS,
  INITIAL_EMPLOYEES,
  INITIAL_LEAVE_APPLICATIONS,
  INITIAL_TRANSACTIONS,
  INITIAL_AUDIT_LOGS,
  INITIAL_PLANT_SHEDS,
  INITIAL_EQUIPMENT_LIST,
  INITIAL_CAMERA_MODELS,
  INITIAL_SERIAL_SHEET_DATA,
} from '../data/initialData';
import { INITIAL_MES_STATIONS } from '../data/initialMesStations';

import {
  ALL_MODULE_KEYS,
  ALL_PERMISSION_KEYS,
  AccessOverrideMode,
  canGrantEditAnyAttendance,
  canManageAllUserAccess,
  checkUserModuleAccess,
  checkUserPermission,
} from '../config/accessControl';

import {
  detectShiftSlotFromTime,
  formatDateDDMMYYYY,
  formatTime12Hour,
  getEmployeeBatchCode,
  getLocalCurrentTime24,
  getRecordCategory,
  getRecordSlot,
  getWindowSpecBySlot,
  isEquipmentDepartment,
  resolveEmployeeByBatchCode,
} from '../utils/qrAttendance';
import {
  evaluateCategoriesPolicy,
  normalizeCategoryKey,
  resolveCategoryPolicy,
  resolvePriorityForPolicy,
} from '../utils/categoryPermissions';
import { calculateAttendanceOT, formatMinutesHM } from '../utils/otHours';

interface AppContextType {
  // Current user & authentication
  currentUser: UserAccount;
  isAuthenticated: boolean;
  setCurrentUser: (user: UserAccount) => void;
  authenticateWithEmployeeId: (identifier: string, password: string) => { success: boolean; message: string; user?: UserAccount };
  logout: () => void;
  users: UserAccount[];
  addUser: (user: Omit<UserAccount, 'id' | 'createdAt'>) => void;
  updateUser: (id: string, updates: Partial<UserAccount>) => void;
  deleteUser: (id: string) => void;
  toggleUserActive: (id: string) => void;
  delegateUserPermission: (targetUserId: string, permissionKey: string, grant: boolean) => { success: boolean; message: string };
  setUserPermission: (targetUserId: string, permissionKey: string, mode: AccessOverrideMode) => { success: boolean; message: string };
  setUserModuleAccess: (targetUserId: string, moduleKey: string, mode: AccessOverrideMode) => { success: boolean; message: string };
  applyUserAccessPreset: (targetUserId: string, preset: 'full' | 'default' | 'readonly') => { success: boolean; message: string };
  bulkUpdateUserAccess: (
    targetUserId: string,
    patch: {
      customPermissions?: string[];
      revokedPermissions?: string[];
      allowedModules?: string[];
      deniedModules?: string[];
    },
    summary?: string
  ) => { success: boolean; message: string };
  
  // Permissions & Module Access checkers
  hasPermission: (permissionKey: string, targetEntity?: any) => boolean;
  canAccessModule: (moduleKey: string) => boolean;

  // Requests (Up to 10 materials, auto-complete code/name, category-based EQ Manager permission, storekeeper-only issuance)
  requests: MaterialRequest[];
  createRequest: (
    req: Omit<MaterialRequest, 'id' | 'createdAt' | 'status' | 'history'>,
    options?: { isPublicSubmission?: boolean }
  ) => MaterialRequest;
  processNormalRequestStore: (
    requestId: string,
    accepted: boolean,
    remarks: string,
    escalateToManager?: boolean
  ) => void;
  processCriticalRequestStore: (requestId: string, accepted: boolean, remarks: string) => void;
  approveRequestIncharge: (requestId: string, approved: boolean, remarks: string) => void;
  approveRequestManager: (requestId: string, approved: boolean, remarks: string) => void;
  issueRequestedMaterial: (requestId: string, remarks: string) => { success: boolean; message: string };

  // Downtime (Manpower loss removed, Shed filter, line engineer leaderboard)
  downtimeRecords: DowntimeRecord[];
  addDowntimeRecord: (record: Omit<DowntimeRecord, 'id'>) => void;
  addDowntimeRecordsBatch: (records: Omit<DowntimeRecord, 'id'>[], batchLabel?: string) => DowntimeRecord[];
  updateDowntimeRecord: (id: string, updates: Partial<DowntimeRecord>) => void;
  deleteDowntimeRecord: (id: string) => void;
  importDowntimeRecords: (records: Omit<DowntimeRecord, 'id'>[]) => void;

  // Attendance & Shift Rotation
  attendanceRecords: AttendanceRecord[];
  markAttendance: (record: Omit<AttendanceRecord, 'id' | 'timestamp' | 'markedByUserId' | 'markedByUserName'>) => { success: boolean; message: string };
  markAttendanceByQR: (
    rawQrText: string,
    options?: { date?: string; time24?: string; enforceShed?: string }
  ) => {
    success: boolean;
    alreadyMarked?: boolean;
    message: string;
    record?: AttendanceRecord;
    employee?: EmployeeMember;
  };
  updateAttendanceRecord: (
    id: string,
    status: AttendanceStatus,
    overrides?: { scanSlot?: AttendanceScanSlot; scanTime?: string; inTime?: string; outTime?: string }
  ) => { success: boolean; message: string };
  updateAttendanceInOut: (params: {
    recordId?: string;
    employeeId?: string;
    date?: string;
    shift?: ShiftType;
    inTime: string;
    outTime: string;
    remarks?: string;
  }) => { success: boolean; message: string; record?: AttendanceRecord };
  upsertManualAttendance: (params: {
    employeeId: string;
    date: string;
    slot: AttendanceScanSlot;
    status: AttendanceStatus;
    scanTime?: string;
    inTime?: string;
    outTime?: string;
    remarks?: string;
  }) => { success: boolean; message: string; record?: AttendanceRecord };
  deleteAttendanceRecord: (id: string) => { success: boolean; message: string };
  finalizeDailyAttendanceBatch: (params: {
    date: string;
    entries: {
      employeeId: string;
      action: 'Leave' | 'Emergency Leave' | 'Absent' | 'Suspended' | 'Drop';
      remarks?: string;
    }[];
  }) => {
    success: boolean;
    message: string;
    updatedCount: number;
    droppedCount: number;
    nextRecords: AttendanceRecord[];
  };
  isAttendanceLocked: (record: AttendanceRecord) => boolean;
  correctionRequests: AttendanceCorrectionRequest[];
  requestAttendanceCorrection: (req: Omit<AttendanceCorrectionRequest, 'id' | 'requestedAt' | 'status'>) => void;
  verifyAttendanceCorrection: (reqId: string, approved: boolean, remarks: string) => void;
  
  // Shift Rotation (Store Keeper & Equipment Incharge)
  rotateEmployeeShift: (employeeId: string, newShift: ShiftType, reason: string, targetDate?: string) => void;

  // Leave Applications (Line Engineer Leave Requests)
  leaveApplications: LeaveApplication[];
  applyLeave: (app: Omit<LeaveApplication, 'id' | 'appliedAt' | 'status'>) => void;
  approveLeaveIncharge: (id: string, approved: boolean, remarks: string) => void;
  approveLeaveManager: (id: string, approved: boolean, remarks: string) => void;

  // RCA
  rcaCases: RCACase[];
  addRCACase: (rca: Omit<RCACase, 'id'>) => void;
  updateRCACase: (id: string, updates: Partial<RCACase>) => void;

  // Workorders (Serial Scanner Lookup & Excel Import, no quantity tracking)
  workorders: Workorder[];
  addWorkorder: (wo: Omit<Workorder, 'id' | 'entryDateTime' | 'suggestions' | 'auditHistory'>) => void;
  updateWorkorder: (id: string, updates: Partial<Workorder>) => void;
  addWorkorderSuggestion: (woId: string, comment: string) => void;
  lookupWorkorder: (serialNumber: string) => Workorder | undefined;
  importWorkorders: (imported: Omit<Workorder, 'id' | 'entryDateTime' | 'suggestions' | 'auditHistory'>[]) => void;

  // Inventory
  inventory: InventoryItem[];
  inventoryCategories: string[];
  categoryApprovalPolicies: Record<string, CategoryApprovalPolicy>;
  getCategoryApprovalPolicy: (categoryName: string) => CategoryApprovalPolicy;
  setCategoryApprovalPolicy: (categoryName: string, policy: CategoryApprovalPolicy) => void;
  addInventoryCategory: (categoryName: string, policy?: CategoryApprovalPolicy) => void;
  removeInventoryCategory: (categoryName: string) => void;
  transactions: StockTransaction[];
  addInventoryItem: (item: Omit<InventoryItem, 'id' | 'currentStock'>) => void;
  updateInventoryItem: (id: string, updates: Partial<InventoryItem>) => void;
  deleteInventoryItem: (id: string) => void;
  deleteInventoryItems: (ids: string[]) => number;
  importInventoryMasterExcel: (
    rows: StockMasterExcelRow[],
    options?: { sourceFileName?: string; logLedgerReceipts?: boolean }
  ) => { createdCount: number; updatedCount: number; totalQtyAdded: number };
  adjustInventoryStock: (materialCode: string, qtyDelta: number, reason: string) => void;
  addStockTransaction: (entry: Omit<StockTransaction, 'id' | 'timestamp' | 'storeKeeperName'>) => void;
  updateStockTransaction: (id: string, updates: Partial<StockTransaction>) => void;
  deleteStockTransaction: (id: string) => void;
  approveLedgerEntryByEqManager: (
    id: string,
    approved: boolean,
    remarks?: string
  ) => { success: boolean; message: string };
  importStockTransactions: (transactions: StockTransaction[]) => void;

  // Plant Master: Sheds, Lines, Equipment Master (Shed 1, 3, 4) & Camera Models
  plantSheds: PlantShed[];
  addPlantShed: (shed: Omit<PlantShed, 'id'>) => void;
  updatePlantShed: (id: string, updates: Partial<PlantShed>) => void;
  deletePlantShed: (id: string) => void;
  addLineToShed: (shedId: string, lineName: string) => void;
  removeLineFromShed: (shedId: string, lineName: string) => void;
  equipments: EquipmentMaster[];
  addEquipment: (eq: Omit<EquipmentMaster, 'id'>) => void;
  updateEquipment: (id: string, updates: Partial<EquipmentMaster>) => void;
  deleteEquipment: (id: string) => void;
  updateEquipmentStatus: (id: string, status: EquipmentMaster['status'], notes?: string) => void;
  recordEquipmentPM: (
    equipmentId: string,
    log: Omit<PMLogEntry, 'id' | 'recordedAt'>,
    machineStatusAfterPM?: EquipmentMaster['status']
  ) => void;
  deleteEquipmentPMLog: (equipmentId: string, logId: string) => void;
  cameraModels: CameraModelMaster[];
  addCameraModel: (model: Omit<CameraModelMaster, 'id'>) => void;
  deleteCameraModel: (id: string) => void;
  toggleCameraModelActive: (id: string) => void;
  productionStages: string[];
  addProductionStage: (stageName: string) => void;
  removeProductionStage: (stageName: string) => void;

  // MES Station & Stage Process SOP Guides (Editable with Setup Steps, Images & Videos)
  mesStations: MESStationGuide[];
  addMesStation: (station: Omit<MESStationGuide, 'id' | 'updatedAt' | 'updatedBy'>) => MESStationGuide;
  updateMesStation: (id: string, updates: Partial<MESStationGuide>) => void;
  deleteMesStation: (id: string) => void;

  // Equipment Attendance Employees & Contract Roster
  employees: EmployeeMember[];
  addEmployee: (employee: Omit<EmployeeMember, 'id'> & { id?: string }) => void;
  updateEmployee: (id: string, updates: Partial<EmployeeMember>) => void;
  deleteEmployee: (id: string) => void;
  dropEmployee: (id: string, reason: string) => void;
  toggleEmployeeShift: (id: string) => void;

  // Serial Sheet: Insert Excel files -> Search SN across all uploaded sheets
  serialSheetData: SerialSheetEntry[];
  activeSerialSheetName: string;
  uploadedSerialSheets: UploadedExcelSheet[];
  insertSerialSheet: (entries: SerialSheetEntry[], filename: string, sheetNames?: string[], replaceAll?: boolean) => void;
  removeUploadedSerialSheet: (sheetId: string) => void;
  searchSerialNumberInSheet: (serialNumber: string) => SerialSheetEntry | undefined;

  // System Config, Theme & Audit
  theme: 'dark' | 'light';
  setTheme: (theme: 'dark' | 'light') => void;
  toggleTheme: () => void;
  systemConfig: SystemConfig;
  updateSystemConfig: (updates: Partial<SystemConfig>) => void;
  auditLogs: AuditLogEntry[];
  addAuditLog: (module: AuditLogEntry['module'], action: string, entityId: string, details: string, prev?: string, next?: string) => void;

  // Reset & Backup
  resetToDefaultData: () => void;
  exportDatabaseJson: () => string;
  restoreDatabaseJson: (jsonString: string) => boolean;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

const STORAGE_KEY = 'ail_dixon_equipment_sys_v2';

const DEFAULT_PRODUCTION_STAGES: string[] = [
  'Stage 1 - SMT & Stencil',
  'Stage 2 - FA Input (PCB)',
  'Stage 3 - Firmware Flashing',
  'Stage 4 - Optical Focusing & Merging',
  'Stage 5 - Dark Room Lux Test',
  'Stage 6 - PoE & Burn-In Test',
  'Stage 7 - Gift Box & Packaging QC',
  'Stage 8 - Laser Marking & Labeling',
  'Stage 9 - Aging & Heat Run',
  'Stage 10 - Final OQC & Carton Dispatch',
];

const getLocalTodayDate = (): string => {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
};

const formatLedgerMonth = (dateStr?: string): string => {
  const base = dateStr && /^\d{4}-\d{2}-\d{2}/.test(dateStr) ? dateStr.slice(0, 10) : getLocalTodayDate();
  const [y, m] = base.split('-');
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const idx = Math.max(0, Math.min(11, parseInt(m, 10) - 1));
  return `${months[idx]}-${y}`;
};

const detectCurrentShiftLabel = (): string => {
  const hr = new Date().getHours();
  return hr >= 7 && hr < 19 ? 'Day Shift' : 'Night Shift';
};

const formatUserGivenBy = (user: UserAccount): string => {
  const cleanName = (user.name || '').replace(/\s*\([^)]*\)\s*$/, '').trim() || user.username;
  const loginId = (user.employeeId || user.username || '').trim();
  return loginId ? `${cleanName} (${loginId})` : cleanName;
};

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const loadSaved = <T,>(key: string, defaultVal: T): T => {
    try {
      const data = localStorage.getItem(`${STORAGE_KEY}_${key}`);
      return data ? JSON.parse(data) : defaultVal;
    } catch {
      return defaultVal;
    }
  };

  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    const saved = loadSaved<'dark' | 'light'>('theme_v2', 'light');
    return saved === 'dark' ? 'dark' : 'light';
  });
  const toggleTheme = () => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    root.classList.toggle('light', theme === 'light');
    root.setAttribute('data-theme', theme);
    root.style.colorScheme = theme;
    try {
      localStorage.setItem(`${STORAGE_KEY}_theme_v2`, JSON.stringify(theme));
    } catch {
      // ignore storage quota
    }
  }, [theme]);

  const [systemConfig, setSystemConfig] = useState<SystemConfig>(() => loadSaved('config', INITIAL_SYSTEM_CONFIG));
  const [users, setUsers] = useState<UserAccount[]>(() => {
    const saved = loadSaved<UserAccount[]>('users', INITIAL_USERS);
    const cleaned = saved.filter(
      (u) => !(u.id === 'usr-006' && (u.username === 'deepak.leader' || u.role === 'Line Leader'))
    );
    return cleaned.length > 0 ? cleaned : INITIAL_USERS;
  });
  const [currentUser, setCurrentUserState] = useState<UserAccount>(() => {
    const saved = loadSaved<UserAccount | null>('curr_user', null);
    if (saved && !(saved.id === 'usr-006' && (saved.username === 'deepak.leader' || saved.role === 'Line Leader'))) {
      return saved;
    }
    return users[0] || INITIAL_USERS[0];
  });
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() =>
    loadSaved<boolean>('is_authenticated', false)
  );
  const setCurrentUser = (user: UserAccount) => {
    setCurrentUserState(user);
    setIsAuthenticated(true);
  };
  const SEED_REQUEST_IDS = new Set([
    'REQ-2026-001',
    'REQ-2026-002',
    'REQ-2026-003',
    'REQ-2026-004',
  ]);
  const [requests, setRequests] = useState<MaterialRequest[]>(() => {
    const saved = loadSaved<MaterialRequest[]>('requests', INITIAL_REQUESTS);
    return saved.filter((r) => !SEED_REQUEST_IDS.has(r.id));
  });
  const [downtimeRecords, setDowntimeRecords] = useState<DowntimeRecord[]>(() => loadSaved('downtime', INITIAL_DOWNTIME_RECORDS));
  const [attendanceRecords, setAttendanceRecords] = useState<AttendanceRecord[]>(() => loadSaved('attendance', INITIAL_ATTENDANCE_RECORDS));
  const [leaveApplications, setLeaveApplications] = useState<LeaveApplication[]>(() => loadSaved('leaves', INITIAL_LEAVE_APPLICATIONS));
  const [correctionRequests, setCorrectionRequests] = useState<AttendanceCorrectionRequest[]>(() => loadSaved('corrections', []));
  const [rcaCases, setRcaCases] = useState<RCACase[]>(() => loadSaved('rca', INITIAL_RCA_CASES));
  const [workorders, setWorkorders] = useState<Workorder[]>(() => loadSaved('workorders', INITIAL_WORKORDERS));
  const SEED_INVENTORY_IDS = new Set([
    'inv-001',
    'inv-002',
    'inv-003',
    'inv-004',
    'inv-005',
    'inv-006',
    'inv-007',
  ]);
  const [inventory, setInventory] = useState<InventoryItem[]>(() => {
    const saved = loadSaved<InventoryItem[]>('inventory', INITIAL_INVENTORY);
    return saved.filter((item) => !SEED_INVENTORY_IDS.has(item.id));
  });
  const DEFAULT_INVENTORY_CATEGORIES = [
    'Asset',
    'Consumable',
    'General Spare',
    'JIG',
    'Machine Spare',
    'Stationary',
    'Testing Board',
    'Tools and Accessories',
  ];
  const [inventoryCategories, setInventoryCategories] = useState<string[]>(() => {
    const saved = loadSaved<string[]>('inventory_categories', []);
    const existingLower = new Set(saved.map((c) => c.trim().toLowerCase()));
    const merged = [...saved];
    DEFAULT_INVENTORY_CATEGORIES.forEach((cat) => {
      if (!existingLower.has(cat.toLowerCase())) {
        merged.push(cat);
      }
    });
    return merged;
  });
  const [categoryApprovalPolicies, setCategoryApprovalPolicies] = useState<
    Record<string, CategoryApprovalPolicy>
  >(() => loadSaved('category_approval_policies', {}));
  const SEED_TRANSACTION_IDS = new Set([
    'TXN-2026-0309',
    'TXN-2026-0310',
    'TXN-2026-0311',
    'TXN-2026-0312',
  ]);
  const [transactions, setTransactions] = useState<StockTransaction[]>(() => {
    const saved = loadSaved<StockTransaction[]>('transactions', INITIAL_TRANSACTIONS);
    return saved.filter((t) => !SEED_TRANSACTION_IDS.has(t.id));
  });
  const SEED_MATERIAL_AUDIT_IDS = new Set(['AUD-002', 'AUD-004']);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(() => {
    const saved = loadSaved<AuditLogEntry[]>('audit', INITIAL_AUDIT_LOGS);
    return saved.filter((a) => !SEED_MATERIAL_AUDIT_IDS.has(a.id));
  });
  const [plantSheds, setPlantSheds] = useState<PlantShed[]>(() => loadSaved('plant_sheds', INITIAL_PLANT_SHEDS));
  const [equipments, setEquipments] = useState<EquipmentMaster[]>(() => loadSaved('equipments', INITIAL_EQUIPMENT_LIST));
  const [cameraModels, setCameraModels] = useState<CameraModelMaster[]>(() => loadSaved('camera_models', INITIAL_CAMERA_MODELS));
  const [productionStages, setProductionStages] = useState<string[]>(() => loadSaved('production_stages', DEFAULT_PRODUCTION_STAGES));
  const [mesStations, setMesStations] = useState<MESStationGuide[]>(() => loadSaved('mes_stations', INITIAL_MES_STATIONS));
  const [serialSheetData, setSerialSheetData] = useState<SerialSheetEntry[]>(() => loadSaved('serial_sheet_data', INITIAL_SERIAL_SHEET_DATA));
  const [activeSerialSheetName, setActiveSerialSheetName] = useState<string>(() => loadSaved('serial_sheet_name', 'CP_PLUS_Serial_Master.xlsx'));
  const [uploadedSerialSheets, setUploadedSerialSheets] = useState<UploadedExcelSheet[]>(() =>
    loadSaved('uploaded_serial_sheets', [
      {
        id: 'sheet-init-1',
        filename: 'CP_PLUS_Serial_Master.xlsx',
        sheetNames: ['Master Serials'],
        rowCount: INITIAL_SERIAL_SHEET_DATA.length,
        uploadedAt: '2026-11-12T08:00:00Z',
        uploadedBy: 'System Seed',
      },
    ])
  );
  const [employees, setEmployees] = useState<EmployeeMember[]>(() => {
    const loaded = loadSaved<EmployeeMember[]>('employees', INITIAL_EMPLOYEES);
    return loaded.map((e) => ({
      ...e,
      batchCode: getEmployeeBatchCode(e),
      permanentDay: false, // All staff have editable shifts; no fixed shift locks
    }));
  });

  useEffect(() => {
    const safeSave = (key: string, value: unknown) => {
      try {
        localStorage.setItem(`${STORAGE_KEY}_${key}`, JSON.stringify(value));
      } catch {
        // Ignore quota error for this individual key so other keys still persist
      }
    };

    safeSave('config', systemConfig);
    safeSave('users', users);
    if (isAuthenticated) {
      safeSave('curr_user', currentUser);
    } else {
      try {
        localStorage.removeItem(`${STORAGE_KEY}_curr_user`);
      } catch {
        // ignore
      }
    }
    safeSave('is_authenticated', isAuthenticated);
    safeSave('requests', requests);
    safeSave('downtime', downtimeRecords);
    safeSave('attendance', attendanceRecords);
    safeSave('leaves', leaveApplications);
    safeSave('corrections', correctionRequests);
    safeSave('rca', rcaCases);
    safeSave('workorders', workorders);
    safeSave('inventory', inventory);
    safeSave('inventory_categories', inventoryCategories);
    safeSave('category_approval_policies', categoryApprovalPolicies);
    safeSave('transactions', transactions);
    safeSave('audit', auditLogs);
    safeSave('plant_sheds', plantSheds);
    safeSave('equipments', equipments);
    safeSave('camera_models', cameraModels);
    safeSave('production_stages', productionStages);
    safeSave('mes_stations', mesStations);
    safeSave('serial_sheet_data', serialSheetData);
    safeSave('serial_sheet_name', activeSerialSheetName);
    safeSave('uploaded_serial_sheets', uploadedSerialSheets);
    safeSave('employees', employees);
  }, [
    systemConfig,
    users,
    currentUser,
    isAuthenticated,
    requests,
    downtimeRecords,
    attendanceRecords,
    leaveApplications,
    correctionRequests,
    rcaCases,
    workorders,
    inventory,
    inventoryCategories,
    categoryApprovalPolicies,
    transactions,
    auditLogs,
    plantSheds,
    equipments,
    cameraModels,
    productionStages,
    mesStations,
    serialSheetData,
    activeSerialSheetName,
    uploadedSerialSheets,
    employees,
  ]);

  const addAuditLog = (
    module: AuditLogEntry['module'],
    action: string,
    entityId: string,
    details: string,
    previousValue?: string,
    newValue?: string
  ) => {
    const newEntry: AuditLogEntry = {
      id: `AUD-${Date.now().toString().slice(-6)}`,
      userId: currentUser.id,
      userName: currentUser.name,
      userRole: currentUser.role,
      module,
      action,
      entityId,
      previousValue,
      newValue,
      timestamp: new Date().toISOString(),
      details,
    };
    setAuditLogs((prev) => [newEntry, ...prev.slice(0, 499)]);
  };

  // 1-Hour Lock rule for Attendance: once marked, after 1 hour it cannot be changed directly
  const isAttendanceLocked = (record: AttendanceRecord): boolean => {
    if (!record.timestamp) return false;
    const diffMs = Date.now() - new Date(record.timestamp).getTime();
    return diffMs > 3600000; // > 60 minutes
  };

  // Centralized Permission & Module Access Evaluation (honors explicit Allow/Deny overrides + Role Defaults)
  const hasPermission = (permissionKey: string, targetEntity?: any): boolean => {
    return checkUserPermission(currentUser, permissionKey, targetEntity);
  };

  const canAccessModule = (moduleKey: string): boolean => {
    return checkUserModuleAccess(currentUser, moduleKey);
  };

  // Full User Access Control helper (shared by Engineer, Super Admin, and USER_CRUD holders)
  const updateTargetUserAccess = (
    targetUserId: string,
    updater: (u: UserAccount) => UserAccount,
    auditAction: string,
    auditDetailFn: (u: UserAccount) => string,
    successMsgFn: (u: UserAccount) => string
  ): { success: boolean; message: string } => {
    if (!canManageAllUserAccess(currentUser)) {
      return {
        success: false,
        message: 'Access Denied: Only Engineers and Super Admins can modify user access and permissions.',
      };
    }

    const target = users.find((u) => u.id === targetUserId);
    if (!target) {
      return { success: false, message: 'Target user account not found.' };
    }

    const updatedUser = updater(target);
    setUsers((prev) => prev.map((u) => (u.id === targetUserId ? updatedUser : u)));
    if (currentUser.id === targetUserId) {
      setCurrentUser(updatedUser);
    }

    addAuditLog('User Management', auditAction, targetUserId, auditDetailFn(updatedUser));
    return { success: true, message: successMsgFn(updatedUser) };
  };

  // Granular 3-state Permission Control: 'allow' | 'deny' | 'default'
  const setUserPermission = (
    targetUserId: string,
    permissionKey: string,
    mode: AccessOverrideMode
  ): { success: boolean; message: string } => {
    if (permissionKey === 'EDIT_ANY_ATTENDANCE' && !canGrantEditAnyAttendance(currentUser)) {
      return {
        success: false,
        message: 'Only Engineer or Super Admin can grant or modify "Edit Any Attendance" access.',
      };
    }
    return updateTargetUserAccess(
      targetUserId,
      (u) => {
        const nextCustom = (u.customPermissions || []).filter((p) => p !== permissionKey);
        const nextRevoked = (u.revokedPermissions || []).filter((p) => p !== permissionKey);
        if (mode === 'allow') nextCustom.push(permissionKey);
        if (mode === 'deny') nextRevoked.push(permissionKey);
        return {
          ...u,
          customPermissions: nextCustom,
          revokedPermissions: nextRevoked,
        };
      },
      mode === 'allow'
        ? 'Granted Permission'
        : mode === 'deny'
        ? 'Denied Permission'
        : 'Reset Permission to Default',
      (u) => `${currentUser.name} set permission '${permissionKey}' to ${mode.toUpperCase()} for ${u.name} (${u.employeeId})`,
      (u) =>
        `Permission '${permissionKey}' set to ${
          mode === 'allow' ? 'ALLOWED' : mode === 'deny' ? 'DENIED' : 'ROLE DEFAULT'
        } for ${u.name}.`
    );
  };

  // Granular 3-state Sidebar Module Access Control: 'allow' | 'deny' | 'default'
  const setUserModuleAccess = (
    targetUserId: string,
    moduleKey: string,
    mode: AccessOverrideMode
  ): { success: boolean; message: string } => {
    return updateTargetUserAccess(
      targetUserId,
      (u) => {
        const nextAllowed = (u.allowedModules || []).filter((m) => m !== moduleKey);
        const nextDenied = (u.deniedModules || []).filter((m) => m !== moduleKey);
        if (mode === 'allow') nextAllowed.push(moduleKey);
        if (mode === 'deny') nextDenied.push(moduleKey);
        return {
          ...u,
          allowedModules: nextAllowed,
          deniedModules: nextDenied,
        };
      },
      mode === 'allow'
        ? 'Granted Module Access'
        : mode === 'deny'
        ? 'Blocked Module Access'
        : 'Reset Module Access',
      (u) => `${currentUser.name} set module '${moduleKey}' access to ${mode.toUpperCase()} for ${u.name} (${u.employeeId})`,
      (u) =>
        `Section '${moduleKey}' set to ${
          mode === 'allow' ? 'ALLOWED' : mode === 'deny' ? 'BLOCKED' : 'ROLE DEFAULT'
        } for ${u.name}.`
    );
  };

  // Quick Access Presets for any user: Full Control, Role Defaults, or Read-Only Lock
  const applyUserAccessPreset = (
    targetUserId: string,
    preset: 'full' | 'default' | 'readonly'
  ): { success: boolean; message: string } => {
    return updateTargetUserAccess(
      targetUserId,
      (u) => {
        if (preset === 'full') {
          const allowedPerms = canGrantEditAnyAttendance(currentUser)
            ? [...ALL_PERMISSION_KEYS]
            : ALL_PERMISSION_KEYS.filter((p) => p !== 'EDIT_ANY_ATTENDANCE');
          return {
            ...u,
            customPermissions: allowedPerms,
            revokedPermissions: [],
            allowedModules: [...ALL_MODULE_KEYS],
            deniedModules: [],
          };
        }
        if (preset === 'readonly') {
          return {
            ...u,
            customPermissions: [],
            revokedPermissions: [...ALL_PERMISSION_KEYS],
            allowedModules: ['overview'],
            deniedModules: ALL_MODULE_KEYS.filter((m) => m !== 'overview'),
          };
        }
        return {
          ...u,
          customPermissions: [],
          revokedPermissions: [],
          allowedModules: [],
          deniedModules: [],
        };
      },
      `Applied Access Preset (${preset})`,
      (u) => `${currentUser.name} applied '${preset}' access preset to ${u.name} (${u.employeeId})`,
      (u) =>
        preset === 'full'
          ? `Granted full access across all sections & permissions to ${u.name}.`
          : preset === 'readonly'
          ? `Applied Read-Only restricted access to ${u.name}.`
          : `Reset ${u.name} back to standard ${u.role} role defaults.`
    );
  };

  // Bulk access update (e.g., category Allow All / Deny All / Reset)
  const bulkUpdateUserAccess = (
    targetUserId: string,
    patch: {
      customPermissions?: string[];
      revokedPermissions?: string[];
      allowedModules?: string[];
      deniedModules?: string[];
    },
    summary?: string
  ): { success: boolean; message: string } => {
    const canModifyEditAny = canGrantEditAnyAttendance(currentUser);
    return updateTargetUserAccess(
      targetUserId,
      (u) => {
        const prevHasEditCustom = (u.customPermissions || []).includes('EDIT_ANY_ATTENDANCE');
        const prevHasEditRevoked = (u.revokedPermissions || []).includes('EDIT_ANY_ATTENDANCE');
        let nextCustom = patch.customPermissions;
        let nextRevoked = patch.revokedPermissions;

        if (!canModifyEditAny) {
          if (nextCustom !== undefined) {
            nextCustom = nextCustom.filter((p) => p !== 'EDIT_ANY_ATTENDANCE');
            if (prevHasEditCustom) nextCustom.push('EDIT_ANY_ATTENDANCE');
          }
          if (nextRevoked !== undefined) {
            nextRevoked = nextRevoked.filter((p) => p !== 'EDIT_ANY_ATTENDANCE');
            if (prevHasEditRevoked) nextRevoked.push('EDIT_ANY_ATTENDANCE');
          }
        }

        return {
          ...u,
          ...(nextCustom !== undefined ? { customPermissions: nextCustom } : {}),
          ...(nextRevoked !== undefined ? { revokedPermissions: nextRevoked } : {}),
          ...(patch.allowedModules !== undefined ? { allowedModules: patch.allowedModules } : {}),
          ...(patch.deniedModules !== undefined ? { deniedModules: patch.deniedModules } : {}),
        };
      },
      'Bulk Updated User Access',
      (u) => `${currentUser.name} updated access rules for ${u.name}: ${summary || 'Batch update'}`,
      (u) => summary || `Updated access configuration for ${u.name}.`
    );
  };

  // Backward-compatible delegate toggle (delegates to setUserPermission with full Engineer & Super Admin authority)
  const delegateUserPermission = (
    targetUserId: string,
    permissionKey: string,
    grant: boolean
  ): { success: boolean; message: string } => {
    return setUserPermission(targetUserId, permissionKey, grant ? 'allow' : 'default');
  };

  // Credential-based sign-in (supports Employee ID e.g. 403648 or username)
  const authenticateWithEmployeeId = (
    identifier: string,
    password: string
  ): { success: boolean; message: string; user?: UserAccount } => {
    const cleanId = identifier.trim().toLowerCase();
    const cleanPass = password.trim();
    if (!cleanId) {
      return { success: false, message: 'Please enter your Employee ID or Username.' };
    }
    const found = users.find(
      (u) =>
        u.employeeId.trim().toLowerCase() === cleanId ||
        u.username.trim().toLowerCase() === cleanId
    );
    if (!found) {
      return { success: false, message: `No account found for Employee ID "${identifier.trim()}".` };
    }
    if (!found.isActive) {
      return { success: false, message: `Account ${found.employeeId} is deactivated. Contact Super Admin.` };
    }
    const expectedPass = found.password || 'dixon123';
    if (cleanPass !== expectedPass) {
      return { success: false, message: 'Invalid password/credentials. Please verify and try again.' };
    }
    const updatedUser: UserAccount = {
      ...found,
      lastLogin: new Date().toISOString(),
    };
    setUsers((prev) => prev.map((u) => (u.id === found.id ? updatedUser : u)));
    setCurrentUserState(updatedUser);
    setIsAuthenticated(true);
    addAuditLog('Auth', 'Employee ID Login', found.employeeId, `Signed in via Employee ID ${found.employeeId} (${found.role})`);
    return { success: true, message: `Welcome, ${found.name}!`, user: updatedUser };
  };

  const logout = () => {
    addAuditLog(
      'Auth',
      'User Logged Out',
      currentUser.employeeId,
      `${currentUser.name} (${currentUser.role}) signed out of the session.`
    );
    setIsAuthenticated(false);
    try {
      localStorage.removeItem(`${STORAGE_KEY}_curr_user`);
      localStorage.setItem(`${STORAGE_KEY}_is_authenticated`, 'false');
    } catch {
      // ignore storage errors
    }
  };

  // User Management
  const addUser = (userData: Omit<UserAccount, 'id' | 'createdAt'>) => {
    const newUser: UserAccount = {
      ...userData,
      email: (userData.email || '').trim(),
      department: (userData.department || 'Equipment').trim(),
      password: userData.password || 'dixon123',
      id: `usr-${Date.now().toString().slice(-4)}`,
      createdAt: new Date().toISOString(),
      customPermissions: [],
    };
    setUsers((prev) => [...prev, newUser]);

    // STRICT RULE: Only create Attendance Staff Profiles for the Equipment department.
    // Users in Production, Quality, Process, IE, or TRC get login accounts ONLY (no Attendance profile).
    if (newUser.employeeId.trim() && isEquipmentDepartment(newUser.department)) {
      setEmployees((prev) => {
        const exists = prev.some(
          (e) => e.id.trim().toLowerCase() === newUser.employeeId.trim().toLowerCase()
        );
        if (exists) return prev;
        const resolvedEmpId = newUser.employeeId.trim();
        const syncedMember: EmployeeMember = {
          id: resolvedEmpId,
          batchCode: getEmployeeBatchCode({ id: resolvedEmpId }),
          name: newUser.name.replace(/\s*\([^)]*\)\s*$/, '').trim() || newUser.name,
          desig: newUser.role,
          shed: newUser.assignedShed || plantSheds[0]?.name || 'Shed 1',
          area: newUser.assignedArea || 'Production Floor',
          line: newUser.assignedLine || plantSheds[0]?.lines[0] || 'Line 1',
          currentShift: 'Day Shift',
          permanentDay: false,
          employmentType: 'On-roll',
          skillLevel: 'Skilled',
          joiningDate: new Date().toISOString().split('T')[0],
          phone: newUser.phone || '',
          email: newUser.email || '',
          address: newUser.address || '',
          qualification: newUser.qualification || '',
          basicPay: 'Standard Grade',
          performance: 'Active Roster Member',
          isDropped: false,
        };
        return [...prev, syncedMember];
      });
    }

    addAuditLog(
      'User Management',
      'Created User',
      newUser.id,
      `Created account for ${newUser.name} (${newUser.employeeId}) · Dept: ${newUser.department} · Role: ${newUser.role}${
        isEquipmentDepartment(newUser.department) ? ' (Attendance Profile Synced)' : ' (Login Account Only — No Attendance Profile)'
      }`
    );
  };

  const updateUser = (id: string, updates: Partial<UserAccount>) => {
    const existingUser = users.find((u) => u.id === id);
    const oldEmpId = existingUser?.employeeId;
    const effectiveDept = updates.department ?? existingUser?.department ?? 'Equipment';
    const isEquipmentUser = isEquipmentDepartment(effectiveDept);

    setUsers((prev) =>
      prev.map((u) => {
        if (u.id === id) {
          const updated = { ...u, ...updates };
          addAuditLog('User Management', 'Updated User', id, `Updated account properties for ${updated.name} (Dept: ${updated.department})`);
          return updated;
        }
        return u;
      })
    );

    if (currentUser.id === id) {
      setCurrentUserState((prev) => ({ ...prev, ...updates }));
    }

    // Cross-sync shared profile fields ONLY for Equipment department users
    const targetEmpId = (updates.employeeId || oldEmpId || '').trim();
    if (targetEmpId) {
      if (!isEquipmentUser) {
        // If user moved out of Equipment department (e.g. to Production/Quality/Process/IE/TRC),
        // ensure they do NOT remain in the Equipment Attendance Staff Profiles roster.
        if (existingUser && isEquipmentDepartment(existingUser.department)) {
          const matchOld = (oldEmpId || '').trim().toLowerCase();
          const matchNew = targetEmpId.toLowerCase();
          setEmployees((prev) =>
            prev.filter(
              (e) =>
                e.id.trim().toLowerCase() !== matchOld &&
                e.id.trim().toLowerCase() !== matchNew
            )
          );
        }
        return;
      }

      setEmployees((prev) => {
        const idx = prev.findIndex(
          (e) =>
            e.id.trim().toLowerCase() === (oldEmpId || '').trim().toLowerCase() ||
            e.id.trim().toLowerCase() === targetEmpId.toLowerCase()
        );
        const cleanName = updates.name
          ? updates.name.replace(/\s*\([^)]*\)\s*$/, '').trim() || updates.name
          : undefined;

        if (idx >= 0) {
          return prev.map((e, i) =>
            i === idx
              ? {
                  ...e,
                  id: targetEmpId,
                  batchCode: e.batchCode || getEmployeeBatchCode({ id: targetEmpId }),
                  ...(cleanName ? { name: cleanName } : {}),
                  ...(updates.assignedShed !== undefined ? { shed: updates.assignedShed } : {}),
                  ...(updates.assignedLine !== undefined ? { line: updates.assignedLine } : {}),
                  ...(updates.assignedArea !== undefined ? { area: updates.assignedArea } : {}),
                  ...(updates.email !== undefined ? { email: updates.email } : {}),
                  ...(updates.phone !== undefined ? { phone: updates.phone } : {}),
                  ...(updates.address !== undefined ? { address: updates.address } : {}),
                  ...(updates.qualification !== undefined ? { qualification: updates.qualification } : {}),
                }
              : e
          );
        } else if (existingUser) {
          const newEmpRecord: EmployeeMember = {
            id: targetEmpId,
            batchCode: getEmployeeBatchCode({ id: targetEmpId }),
            name: cleanName || existingUser.name.replace(/\s*\([^)]*\)\s*$/, '').trim(),
            desig: updates.role || existingUser.role,
            shed: updates.assignedShed || existingUser.assignedShed || plantSheds[0]?.name || 'Shed 1',
            area: updates.assignedArea || existingUser.assignedArea || 'Production Floor',
            line: updates.assignedLine || existingUser.assignedLine || plantSheds[0]?.lines[0] || 'Line 1',
            currentShift: 'Day Shift',
            permanentDay: false,
            employmentType: 'On-roll',
            skillLevel: 'Skilled',
            joiningDate: new Date().toISOString().split('T')[0],
            phone: updates.phone ?? existingUser.phone ?? '',
            email: updates.email ?? existingUser.email ?? '',
            address: updates.address ?? existingUser.address ?? '',
            qualification: updates.qualification ?? existingUser.qualification ?? '',
            basicPay: 'Standard Grade',
            performance: 'Active Roster Member',
            isDropped: false,
          };
          return [...prev, newEmpRecord];
        }
        return prev;
      });
    }
  };

  const deleteUser = (id: string) => {
    const user = users.find((u) => u.id === id);
    if (!user) return;
    const remainingUsers = users.filter((u) => u.id !== id);
    setUsers(remainingUsers);

    const cleanEmpId = user.employeeId.trim().toLowerCase();
    const stillUsedByAnotherUser =
      cleanEmpId &&
      remainingUsers.some((u) => u.employeeId.trim().toLowerCase() === cleanEmpId);

    if (cleanEmpId && !stillUsedByAnotherUser) {
      setEmployees((prev) => prev.filter((e) => e.id.trim().toLowerCase() !== cleanEmpId));
      setAttendanceRecords((prev) => prev.filter((r) => r.employeeId.trim().toLowerCase() !== cleanEmpId));
      setCorrectionRequests((prev) => prev.filter((c) => c.employeeId.trim().toLowerCase() !== cleanEmpId));
      setLeaveApplications((prev) => prev.filter((l) => l.employeeId.trim().toLowerCase() !== cleanEmpId));
    }

    addAuditLog('User Management', 'Deleted User', id, `Removed user account ${user.name} and synchronized linked roster records`);
  };

  const toggleUserActive = (id: string) => {
    setUsers((prev) =>
      prev.map((u) => {
        if (u.id === id) {
          const nextState = !u.isActive;
          addAuditLog('User Management', nextState ? 'Activated User' : 'Deactivated User', id, `Status set to ${nextState ? 'Active' : 'Deactivated'}`);
          return { ...u, isActive: nextState };
        }
        return u;
      })
    );
  };

  // Helper to resolve effective category policy
  const getCategoryApprovalPolicy = (categoryName: string): CategoryApprovalPolicy => {
    return resolveCategoryPolicy(categoryName, categoryApprovalPolicies);
  };

  // Material Request Workflow (Category-Based EQ Manager Permission + Up to 10 items)
  const createRequest = (
    reqData: Omit<MaterialRequest, 'id' | 'createdAt' | 'status' | 'history'>,
    options?: { isPublicSubmission?: boolean }
  ): MaterialRequest => {
    const year = new Date().getFullYear();
    const maxSeq = requests.reduce((max, r) => {
      const m = r.id.match(/(\d+)$/);
      const n = m ? parseInt(m[1], 10) : 0;
      return Number.isFinite(n) && n > max ? n : max;
    }, requests.length);
    const reqId = `REQ-${year}-${String(maxSeq + 1).padStart(3, '0')}`;
    const initialStatus = 'Pending Store Review';
    const timestamp = new Date().toISOString();
    const isPublic = Boolean(options?.isPublicSubmission);

    // Enrich items with category from inventory master & evaluate EQ Manager permission policy
    const enrichedItems = reqData.items.map((item) => {
      const matched = inventory.find(
        (inv) => inv.materialCode.trim().toLowerCase() === item.materialCode.trim().toLowerCase()
      );
      return {
        ...item,
        category: item.category || matched?.category || '',
      };
    });

    const policyEval = evaluateCategoriesPolicy(
      enrichedItems.map((i) => i.category || ''),
      categoryApprovalPolicies
    );
    const effectivePolicy: CategoryApprovalPolicy =
      reqData.approvalPolicy || policyEval.effectivePolicy;
    const eqPermRequested =
      effectivePolicy === 'mandatory'
        ? true
        : effectivePolicy === 'optional'
        ? Boolean(reqData.eqManagerPermissionRequested) || reqData.priority === 'Critical'
        : false;

    // Automatically resolve priority based on approval permission policy:
    // Mandatory -> Critical; Optional -> Critical if permission requested else Normal; None -> Normal (or manual override)
    const resolvedPriority: RequestPriority =
      effectivePolicy === 'mandatory'
        ? 'Critical'
        : effectivePolicy === 'optional'
        ? resolvePriorityForPolicy('optional', eqPermRequested)
        : reqData.priority || 'Normal';

    const policyTag =
      effectivePolicy === 'mandatory'
        ? ` [EQ Manager Permission MANDATORY: ${policyEval.mandatoryCategories.join(', ') || 'Protected Category'} · Priority auto-set to Critical]`
        : effectivePolicy === 'optional'
        ? eqPermRequested
          ? ' [Optional EQ Manager Permission Requested · Priority auto-set to Critical]'
          : ' [Consumable — Direct Store Issue Allowed · Priority Normal]'
        : ' [No EQ Manager Permission Needed · Priority Normal]';

    const reqType = reqData.newOrReplacement || 'Replacement';
    const actorId = isPublic ? reqData.requesterEmployeeId || reqData.requesterId : currentUser.id;
    const actorName = isPublic ? reqData.requesterName : currentUser.name;
    const actorRole = isPublic ? reqData.requesterRole : currentUser.role;

    const newReq: MaterialRequest = {
      ...reqData,
      items: enrichedItems,
      priority: resolvedPriority,
      newOrReplacement: reqType,
      approvalPolicy: effectivePolicy,
      eqManagerPermissionRequested: eqPermRequested,
      id: reqId,
      createdAt: timestamp,
      status: initialStatus,
      history: [
        {
          id: `log-${Date.now()}`,
          userId: actorId,
          userName: actorName,
          userRole: actorRole,
          action: 'Submitted',
          timestamp,
          remarks: `Request submitted${isPublic ? ' via Direct Request Form (No Login)' : ''} [${reqType}] with ${resolvedPriority} priority for ${enrichedItems.length} material(s).${policyTag} Reason: ${reqData.reason}`,
        },
      ],
    };

    setRequests((prev) => [newReq, ...prev]);

    if (isPublic) {
      const publicAudit: AuditLogEntry = {
        id: `AUD-${Date.now().toString().slice(-6)}`,
        userId: actorId,
        userName: actorName,
        userRole: actorRole,
        module: 'Requests',
        action: 'Created Request',
        entityId: reqId,
        timestamp,
        details: `${actorName} raised ${resolvedPriority} [${reqType}] request (${effectivePolicy}) without login with ${enrichedItems.length} items (${enrichedItems.map((i) => i.materialName).join(', ')})`,
      };
      setAuditLogs((prev) => [publicAudit, ...prev.slice(0, 499)]);
    } else {
      addAuditLog(
        'Requests',
        'Created Request',
        reqId,
        `Raised ${resolvedPriority} [${reqType}] request (${effectivePolicy}) with ${enrichedItems.length} items (${enrichedItems.map((i) => i.materialName).join(', ')})`
      );
    }

    return newReq;
  };

  const processNormalRequestStore = (
    requestId: string,
    accepted: boolean,
    remarks: string,
    escalateToManager?: boolean
  ) => {
    setRequests((prev) =>
      prev.map((req) => {
        if (req.id === requestId) {
          const itemCats = (req.items || []).map((it) => {
            const matched = inventory.find(
              (inv) => inv.materialCode.trim().toLowerCase() === it.materialCode.trim().toLowerCase()
            );
            return it.category || matched?.category || '';
          });
          const policyEval = evaluateCategoriesPolicy(itemCats, categoryApprovalPolicies);
          const effectivePolicy = req.approvalPolicy || policyEval.effectivePolicy;

          const requiresEqManager =
            effectivePolicy === 'mandatory' ||
            (effectivePolicy === 'optional' &&
              (escalateToManager === true ||
                (escalateToManager === undefined && Boolean(req.eqManagerPermissionRequested))));

          const nextStatus = !accepted
            ? 'Rejected'
            : requiresEqManager
            ? 'Pending Manager Approval'
            : 'Approved';

          const defaultRemark = !accepted
            ? 'Rejected by Store Keeper.'
            : requiresEqManager
            ? effectivePolicy === 'mandatory'
              ? `Stock verified by Store Keeper. Mandatory EQ Manager permission required (${policyEval.mandatoryCategories.join(', ') || 'Category Rule'}) — forwarded to EQ Manager.`
              : 'Stock verified by Store Keeper. Forwarded to EQ Manager for optional replacement permission.'
            : 'Stock verified by Store Keeper. No EQ Manager permission required — approved for direct issuance.';

          const updatedHistory = [
            ...req.history,
            {
              id: `log-${Date.now()}`,
              userId: currentUser.id,
              userName: currentUser.name,
              userRole: currentUser.role,
              action: (accepted ? 'Reviewed' : 'Rejected') as any,
              timestamp: new Date().toISOString(),
              remarks: remarks || defaultRemark,
            },
          ];
          addAuditLog(
            'Requests',
            !accepted
              ? 'Store Rejected Request'
              : requiresEqManager
              ? 'Forwarded to EQ Manager'
              : 'Store Approved Request',
            requestId,
            remarks || defaultRemark,
            req.status,
            nextStatus
          );
          return {
            ...req,
            priority: accepted && requiresEqManager ? 'Critical' : req.priority,
            approvalPolicy: effectivePolicy,
            eqManagerPermissionRequested: requiresEqManager ? true : req.eqManagerPermissionRequested,
            status: nextStatus,
            history: updatedHistory,
          };
        }
        return req;
      })
    );
  };

  const processCriticalRequestStore = (requestId: string, accepted: boolean, remarks: string) => {
    setRequests((prev) =>
      prev.map((req) => {
        if (req.id === requestId) {
          const nextStatus = accepted ? 'Pending Equipment Incharge Approval' : 'Rejected';
          const updatedHistory = [
            ...req.history,
            {
              id: `log-${Date.now()}`,
              userId: currentUser.id,
              userName: currentUser.name,
              userRole: currentUser.role,
              action: (accepted ? 'Reviewed' : 'Rejected') as any,
              timestamp: new Date().toISOString(),
              remarks: remarks || (accepted ? 'Store stock verified. Forwarded to Equipment Incharge.' : 'Stock unavailable / Rejected by store.'),
            },
          ];
          addAuditLog('Requests', accepted ? 'Store Verified Critical Request' : 'Store Rejected Critical Request', requestId, remarks, req.status, nextStatus);
          return { ...req, status: nextStatus, history: updatedHistory };
        }
        return req;
      })
    );
  };

  const approveRequestIncharge = (requestId: string, approved: boolean, remarks: string) => {
    setRequests((prev) =>
      prev.map((req) => {
        if (req.id === requestId) {
          if (req.requesterId === currentUser.id && currentUser.role !== 'Super Admin') return req;
          const itemCats = (req.items || []).map((it) => {
            const matched = inventory.find(
              (inv) => inv.materialCode.trim().toLowerCase() === it.materialCode.trim().toLowerCase()
            );
            return it.category || matched?.category || '';
          });
          const policyEval = evaluateCategoriesPolicy(itemCats, categoryApprovalPolicies);
          const effectivePolicy = req.approvalPolicy || policyEval.effectivePolicy;
          const mustRequireManager =
            systemConfig.criticalRequestManagerApprovalRequired ||
            effectivePolicy === 'mandatory' ||
            Boolean(req.eqManagerPermissionRequested);

          const nextStatus = approved
            ? mustRequireManager
              ? 'Pending Manager Approval'
              : 'Approved'
            : 'Rejected';

          const updatedHistory = [
            ...req.history,
            {
              id: `log-${Date.now()}`,
              userId: currentUser.id,
              userName: currentUser.name,
              userRole: currentUser.role,
              action: (approved ? 'Approved' : 'Rejected') as any,
              timestamp: new Date().toISOString(),
              remarks: remarks || (approved ? 'Equipment Incharge technical justification accepted.' : 'Rejected by Equipment Incharge.'),
            },
          ];
          addAuditLog('Requests', approved ? 'Incharge Approved Request' : 'Incharge Rejected Request', requestId, remarks, req.status, nextStatus);
          return { ...req, status: nextStatus, history: updatedHistory };
        }
        return req;
      })
    );
  };

  const approveRequestManager = (requestId: string, approved: boolean, remarks: string) => {
    setRequests((prev) =>
      prev.map((req) => {
        if (req.id === requestId) {
          if (req.requesterId === currentUser.id && currentUser.role !== 'Super Admin') return req;
          const nextStatus = approved ? 'Approved' : 'Rejected';
          const updatedHistory = [
            ...req.history,
            {
              id: `log-${Date.now()}`,
              userId: currentUser.id,
              userName: currentUser.name,
              userRole: currentUser.role,
              action: (approved ? 'Approved' : 'Rejected') as any,
              timestamp: new Date().toISOString(),
              remarks: remarks || (approved ? 'Manager final approval granted. Store Keeper authorized to issue material.' : 'Rejected by Manager.'),
            },
          ];
          addAuditLog('Requests', approved ? 'Manager Approved Request' : 'Manager Rejected Request', requestId, remarks, req.status, nextStatus);
          return { ...req, status: nextStatus, history: updatedHistory };
        }
        return req;
      })
    );
  };

  // Issue requested material — governed by ISSUE_MATERIAL permission
  const issueRequestedMaterial = (
    requestId: string,
    remarks: string
  ): { success: boolean; message: string } => {
    if (!hasPermission('ISSUE_MATERIAL')) {
      return {
        success: false,
        message: 'Security Policy: ISSUE_MATERIAL permission is required to physically issue material.',
      };
    }

    const targetReq = requests.find((r) => r.id === requestId);
    if (!targetReq) return { success: false, message: 'Request not found.' };

    const itemsToIssue = targetReq.items && targetReq.items.length > 0
      ? targetReq.items
      : [
          {
            id: 'legacy-item',
            materialCode: targetReq.materialCode || '',
            materialName: targetReq.materialName || '',
            requestedQty: targetReq.requestedQty || 1,
            unit: 'PCS',
          },
        ];

    // Check inventory stock for all items first
    for (const item of itemsToIssue) {
      const invItem = inventory.find((i) => i.materialCode === item.materialCode);
      if (!invItem || invItem.currentStock < item.requestedQty) {
        return {
          success: false,
          message: `Insufficient inventory for ${item.materialName} (${item.materialCode}). Available: ${
            invItem ? invItem.currentStock : 0
          }, Requested: ${item.requestedQty}`,
        };
      }
    }

    // Deduct stock and log stock transactions
    let updatedInventory = [...inventory];
    const newTxns: StockTransaction[] = [];
    const issuedTimestamp = new Date().toISOString();
    const givenByLabel = formatUserGivenBy(currentUser);
    const resolvedNewOrRep = targetReq.newOrReplacement || 'Replacement';

    for (const item of itemsToIssue) {
      const invItem = updatedInventory.find((i) => i.materialCode === item.materialCode)!;
      const newStock = invItem.currentStock - item.requestedQty;
      const newIssued = invItem.issuedStock + item.requestedQty;

      updatedInventory = updatedInventory.map((i) =>
        i.materialCode === item.materialCode
          ? { ...i, currentStock: newStock, issuedStock: newIssued }
          : i
      );

      const todayStr = getLocalTodayDate();
      newTxns.push({
        id: `TXN-${Date.now().toString().slice(-6)}-${item.materialCode}`,
        transactionDate: todayStr,
        month: formatLedgerMonth(todayStr),
        shift: detectCurrentShiftLabel(),
        materialCode: item.materialCode,
        materialName: item.materialName,
        specification: invItem.specification || '-',
        classification: invItem.category || 'Uncategorized',
        transactionType: 'Issue',
        movement: 'Out',
        quantity: item.requestedQty,
        unit: item.unit || invItem.unit || 'PCS',
        balanceAfter: newStock,
        newOrReplacement: resolvedNewOrRep,
        status: 'Issued',
        area: `${targetReq.shed} · ${targetReq.productionLine}`,
        department: targetReq.department || 'Equipment',
        applicant: targetReq.requesterName,
        referenceRequestId: targetReq.id,
        recipientName: targetReq.requesterName,
        recipientEmployeeId: targetReq.requesterId,
        storeKeeperName: currentUser.name,
        givenBy: givenByLabel,
        givenByEmployeeId: currentUser.employeeId,
        givenByRole: currentUser.role,
        timestamp: issuedTimestamp,
        remarks:
          remarks ||
          `Dispatched [${resolvedNewOrRep}] to ${targetReq.productionLine} against ${targetReq.id} · Given by ${givenByLabel}`,
      });
    }

    setInventory(updatedInventory);
    setTransactions((prev) => [...newTxns, ...prev]);

    // Update request status to Completed and auto-stamp Given By from issuing user's Login ID
    setRequests((prev) =>
      prev.map((req) => {
        if (req.id === requestId) {
          const updatedItems = itemsToIssue.map((i) => ({ ...i, issuedQty: i.requestedQty }));
          const updatedHistory = [
            ...req.history,
            {
              id: `log-${Date.now()}`,
              userId: currentUser.id,
              userName: currentUser.name,
              userRole: currentUser.role,
              action: 'Issued' as any,
              timestamp: issuedTimestamp,
              remarks: `Given by ${givenByLabel} (${currentUser.role}) — issued all ${itemsToIssue.length} material(s) [${resolvedNewOrRep}]. ${remarks}`,
            },
            {
              id: `log-${Date.now() + 1}`,
              userId: currentUser.id,
              userName: currentUser.name,
              userRole: currentUser.role,
              action: 'Completed' as any,
              timestamp: issuedTimestamp,
              remarks: `Material issuance complete (${resolvedNewOrRep}). Handover confirmed by Login ID ${currentUser.employeeId}.`,
            },
          ];
          return {
            ...req,
            items: updatedItems,
            issuedByUserId: currentUser.id,
            issuedByEmployeeId: currentUser.employeeId,
            issuedByName: currentUser.name,
            issuedByRole: currentUser.role,
            issuedAt: issuedTimestamp,
            status: 'Completed',
            history: updatedHistory,
          };
        }
        return req;
      })
    );

    addAuditLog(
      'Inventory',
      'Stock Issued (Given By Login ID)',
      requestId,
      `Given by ${givenByLabel} (${currentUser.role}) — issued ${itemsToIssue.length} item(s) [${resolvedNewOrRep}] to ${targetReq.requesterName}`
    );

    return { success: true, message: 'All materials successfully issued and inventory updated.' };
  };

  // Downtime Management (manpower loss removed per request)
  const addDowntimeRecord = (recordData: Omit<DowntimeRecord, 'id'>) => {
    const suffix = `${Date.now().toString().slice(-4)}${Math.floor(Math.random() * 10)}`;
    const prefix = recordData.entryMode === 'Manual Paper Sheet' ? 'DT-PPR' : 'DT-2026';
    const dtId = `${prefix}-${suffix}`;
    const newRecord: DowntimeRecord = {
      ...recordData,
      id: dtId,
    };
    setDowntimeRecords((prev) => [newRecord, ...prev]);
    const modeNote =
      recordData.entryMode === 'Manual Paper Sheet'
        ? ` [Manual Paper Sheet${recordData.paperSheetRef ? ` #${recordData.paperSheetRef}` : ''} by ${
            recordData.enteredByRole || 'Data Entry Person'
          } · Signed: ${recordData.productionSignedBy || recordData.pd_ll} / ${
            recordData.eqSignedBy || recordData.engineerName
          }]`
        : '';
    addAuditLog(
      'Downtime',
      recordData.entryMode === 'Manual Paper Sheet'
        ? 'Logged Manual Paper Downtime Sheet'
        : 'Logged Downtime',
      dtId,
      `Downtime on ${recordData.line} in ${recordData.shed}: ${recordData.downtimeMinutes} mins${modeNote}`
    );
  };

  const addDowntimeRecordsBatch = (
    recordsData: Omit<DowntimeRecord, 'id'>[],
    batchLabel?: string
  ): DowntimeRecord[] => {
    if (!recordsData.length) return [];
    const baseStamp = Date.now().toString().slice(-5);
    const created: DowntimeRecord[] = recordsData.map((recordData, idx) => {
      const prefix = recordData.entryMode === 'Manual Paper Sheet' ? 'DT-PPR' : 'DT-2026';
      const seq = String(idx + 1).padStart(2, '0');
      return {
        ...recordData,
        id: `${prefix}-${baseStamp}${seq}`,
      };
    });
    setDowntimeRecords((prev) => [...created, ...prev]);

    const totalMins = created.reduce((acc, r) => acc + (r.downtimeMinutes || 0), 0);
    const shedsCovered = Array.from(new Set(created.map((r) => r.shed || 'Shed 1'))).join(', ');
    const roleLabel = created[0]?.enteredByRole || 'Data Entry Person';
    const prodSign = created[0]?.productionSignedBy || created[0]?.pd_ll || '—';
    const eqSign = created[0]?.eqSignedBy || created[0]?.engineerName || '—';

    addAuditLog(
      'Downtime',
      'Logged Overall Shed Paper Downtime Batch',
      `BATCH-${created.length}-${baseStamp}`,
      `Entered ${created.length} signed paper downtime entr${created.length === 1 ? 'y' : 'ies'} (${totalMins} mins total) across ${
        batchLabel || shedsCovered
      } by ${roleLabel} · Signed: Prod (${prodSign}) / EQ (${eqSign})`
    );
    return created;
  };

  const updateDowntimeRecord = (id: string, updates: Partial<DowntimeRecord>) => {
    setDowntimeRecords((prev) =>
      prev.map((item) => {
        if (item.id === id) {
          addAuditLog('Downtime', 'Updated Downtime Record', id, `Updated downtime details on ${item.line}`);
          return { ...item, ...updates };
        }
        return item;
      })
    );
  };

  const deleteDowntimeRecord = (id: string) => {
    setDowntimeRecords((prev) => prev.filter((d) => d.id !== id));
    addAuditLog('Downtime', 'Deleted Downtime Record', id, `Removed downtime entry`);
  };

  const importDowntimeRecords = (imported: Omit<DowntimeRecord, 'id'>[]) => {
    const mapped: DowntimeRecord[] = imported.map((r, idx) => ({
      ...r,
      id: `DT-IMP-${Date.now().toString().slice(-4)}-${idx + 1}`,
    }));
    setDowntimeRecords((prev) => [...mapped, ...prev]);
    addAuditLog('Downtime', 'Imported Excel Downtime Data', `BATCH-${mapped.length}`, `Imported ${mapped.length} records into downtime database`);
  };

  // Attendance Management with 1-hour Lock & Live Update Sync (Supports separate OT & General per shift)
  const markAttendance = (
    data: Omit<AttendanceRecord, 'id' | 'timestamp' | 'markedByUserId' | 'markedByUserName'>
  ): { success: boolean; message: string } => {
    const cleanEmpId = data.employeeId.trim().toLowerCase();
    const targetCategory = data.attendanceCategory || (data.scanSlot?.includes('OT') ? 'OT' : 'General');
    const targetSlot =
      data.scanSlot ||
      (data.shift === 'Night Shift'
        ? targetCategory === 'OT'
          ? 'Night OT'
          : 'Night General'
        : targetCategory === 'OT'
        ? 'Morning OT'
        : 'Day General');

    const existing = attendanceRecords.find((r) => {
      const recCategory = getRecordCategory(r);
      const recSlot = getRecordSlot(r);
      return (
        r.employeeId.trim().toLowerCase() === cleanEmpId &&
        r.date === data.date &&
        (recSlot === targetSlot || (r.shift === data.shift && recCategory === targetCategory))
      );
    });

    const normalizedData = {
      ...data,
      attendanceCategory: targetCategory,
      scanSlot: targetSlot,
      scanMethod: data.scanMethod || 'Manual',
    };

    if (existing) {
      if (isAttendanceLocked(existing) && currentUser.role !== 'Super Admin') {
        return {
          success: false,
          message: `${targetSlot} attendance already marked for ${data.employeeName} (${data.employeeId}) on ${data.date} as '${existing.status}' (>1hr locked). Submit a correction request to modify.`,
        };
      }

      const updatedTimestamp = new Date().toISOString();
      setAttendanceRecords((prev) =>
        prev.map((r) =>
          r.id === existing.id
            ? {
                ...r,
                ...normalizedData,
                timestamp: updatedTimestamp,
                markedByUserId: currentUser.id,
                markedByUserName: currentUser.name,
              }
            : r
        )
      );
      addAuditLog(
        'Attendance',
        'Updated Attendance Entry',
        existing.id,
        `${data.employeeName} updated from ${existing.status} to ${data.status} for ${targetSlot} on ${data.date}`
      );
      return {
        success: true,
        message: `Updated ${targetSlot} attendance for ${data.employeeName} (${data.date}) → ${data.status}.`,
      };
    }

    const newRecord: AttendanceRecord = {
      ...normalizedData,
      id: `att-${Date.now().toString().slice(-6)}-${Math.random().toString(36).slice(2, 5)}`,
      timestamp: new Date().toISOString(),
      markedByUserId: currentUser.id,
      markedByUserName: currentUser.name,
    };

    setAttendanceRecords((prev) => [newRecord, ...prev]);
    addAuditLog(
      'Attendance',
      normalizedData.scanMethod === 'QR Scan' ? 'QR Scanned Attendance' : 'Marked Attendance',
      newRecord.id,
      `${data.employeeName} (${data.batchCode || data.employeeId}) marked ${data.status} for ${targetSlot} on ${data.date}${data.scanTime ? ` at ${formatTime12Hour(data.scanTime)}` : ''}`
    );
    return {
      success: true,
      message: `Marked ${targetSlot} attendance for ${data.employeeName} (${formatDateDDMMYYYY(data.date)}) → ${data.status}.`,
    };
  };

  // QR / Batch Code Attendance Scanner (Auto-detects Morning OT, Day General, Night OT, Night General)
  const markAttendanceByQR = (
    rawQrText: string,
    options?: { date?: string; time24?: string; enforceShed?: string }
  ): {
    success: boolean;
    alreadyMarked?: boolean;
    message: string;
    record?: AttendanceRecord;
    employee?: EmployeeMember;
  } => {
    const employee = resolveEmployeeByBatchCode(rawQrText, employees);
    if (!employee) {
      return {
        success: false,
        message: `Batch Code / QR "${rawQrText.trim()}" not found in Staff Profiles. Verify badge code or register employee first.`,
      };
    }

    if (employee.isDropped) {
      return {
        success: false,
        employee,
        message: `${employee.name} (${getEmployeeBatchCode(employee)}) is marked as Dropped / Relieved and cannot be scanned for attendance.`,
      };
    }

    if (options?.enforceShed && options.enforceShed !== 'All' && employee.shed !== options.enforceShed) {
      return {
        success: false,
        employee,
        message: `Shed mismatch: ${employee.name} belongs to ${employee.shed}, but scanner is locked to ${options.enforceShed}. Switch shed filter to All or ${employee.shed}.`,
      };
    }

    const canEditAny = hasPermission('EDIT_ANY_ATTENDANCE');
    const liveDate = getLocalTodayDate();
    const liveTime = getLocalCurrentTime24();

    // Standard accounts are STRICTLY locked to real-time system date & active shift window.
    // Only accounts granted 'EDIT_ANY_ATTENDANCE' by an Engineer/Super Admin can override date/time.
    const scanDate = canEditAny && options?.date ? options.date : liveDate;
    const scanTime = canEditAny && options?.time24 ? options.time24 : liveTime;
    const isOverrideUsed = canEditAny && (scanDate !== liveDate || scanTime !== liveTime);
    const detected = detectShiftSlotFromTime(scanTime);

    if (!detected.matched || !detected.slot || !detected.shift || !detected.category) {
      return {
        success: false,
        employee,
        message: `Scanner Locked: Current time (${formatTime12Hour(scanTime)}) is outside scheduled QR shift windows. ${detected.nextWindowHint}`,
      };
    }

    const batchCode = getEmployeeBatchCode(employee);
    const cleanEmpId = employee.id.trim().toLowerCase();
    const existing = attendanceRecords.find(
      (r) =>
        r.employeeId.trim().toLowerCase() === cleanEmpId &&
        r.date === scanDate &&
        getRecordSlot(r) === detected.slot
    );

    if (existing) {
      return {
        success: true,
        alreadyMarked: true,
        employee,
        record: existing,
        message: `${employee.name} (${batchCode}) is ALREADY marked Present for ${detected.slot} on ${formatDateDDMMYYYY(scanDate)} (scanned at ${formatTime12Hour(existing.scanTime || scanTime)}).`,
      };
    }

    const qrOt = calculateAttendanceOT({
      shift: detected.shift,
      inTime: scanTime,
      status: 'Present',
      fallbackScanTime: scanTime,
      fallbackCategory: detected.category,
    });

    const newRecord: AttendanceRecord = {
      id: `qr-${Date.now().toString().slice(-6)}-${Math.random().toString(36).slice(2, 5)}`,
      employeeId: employee.id,
      batchCode,
      employeeName: employee.name,
      date: scanDate,
      shift: detected.shift,
      attendanceCategory: detected.category,
      scanSlot: detected.slot,
      scanTime,
      inTime: scanTime,
      regularMinutes: qrOt.regularMinutes,
      otMinutes: qrOt.otMinutes,
      otHours: qrOt.otHours,
      scanMethod: isOverrideUsed ? 'Manual' : 'QR Scan',
      area: employee.area,
      line: employee.line,
      shed: employee.shed,
      designation: employee.desig,
      status: 'Present',
      employmentType: employee.employmentType,
      skillLevel: employee.skillLevel,
      markedByUserId: currentUser.id,
      markedByUserName: `${currentUser.name} (${currentUser.employeeId})`,
      timestamp: new Date().toISOString(),
    };

    setAttendanceRecords((prev) => [newRecord, ...prev]);
    addAuditLog(
      'Attendance',
      isOverrideUsed ? `Engineer Override QR · ${detected.slot}` : `QR Scan · ${detected.slot}`,
      newRecord.id,
      `Scanned Batch ${batchCode} (${employee.name}) on ${formatDateDDMMYYYY(scanDate)} at ${formatTime12Hour(scanTime)} → ${detected.label} by ${currentUser.name} (${currentUser.employeeId})`
    );

    return {
      success: true,
      alreadyMarked: false,
      employee,
      record: newRecord,
      message: `✓ ${employee.name} (${batchCode}) marked Present for ${detected.label} on ${formatDateDDMMYYYY(scanDate)} at ${formatTime12Hour(scanTime)}.`,
    };
  };

  // Update attendance: ONLY permitted for login accounts granted EDIT_ANY_ATTENDANCE by Engineer / Super Admin
  const updateAttendanceRecord = (
    id: string,
    status: AttendanceStatus,
    overrides?: { scanSlot?: AttendanceScanSlot; scanTime?: string; inTime?: string; outTime?: string }
  ): { success: boolean; message: string } => {
    const record = attendanceRecords.find((r) => r.id === id);
    if (!record) return { success: false, message: 'Record not found.' };

    if (!hasPermission('EDIT_ANY_ATTENDANCE')) {
      return {
        success: false,
        message: 'Direct attendance editing is locked. Ask an Engineer to grant "Edit Any Attendance" permission in Users & Permissions, or submit a Correction Request.',
      };
    }

    const nextSlot = overrides?.scanSlot || getRecordSlot(record);
    const slotSpec = getWindowSpecBySlot(nextSlot);
    const nextScanTime = overrides?.scanTime || record.scanTime || slotSpec.sampleTime24;
    const nextInTime = overrides?.inTime !== undefined ? overrides.inTime : record.inTime || nextScanTime;
    const nextOutTime = overrides?.outTime !== undefined ? overrides.outTime : record.outTime || '';
    const otCalc = calculateAttendanceOT({
      shift: slotSpec.shift,
      inTime: nextInTime,
      outTime: nextOutTime,
      status,
      fallbackScanTime: nextScanTime,
      fallbackCategory: slotSpec.category,
    });

    setAttendanceRecords((prev) =>
      prev.map((r) =>
        r.id === id
          ? {
              ...r,
              status,
              scanSlot: nextSlot,
              shift: slotSpec.shift,
              attendanceCategory: otCalc.otMinutes > 0 ? 'OT' : slotSpec.category,
              scanTime: nextScanTime,
              inTime: nextInTime || undefined,
              outTime: nextOutTime || undefined,
              regularMinutes: otCalc.regularMinutes,
              otMinutes: otCalc.otMinutes,
              otHours: otCalc.otHours,
              correctionHistory: [
                ...(r.correctionHistory || []),
                {
                  correctedBy: `${currentUser.name} (${currentUser.employeeId})`,
                  previousStatus: r.status,
                  newStatus: status,
                  reason: `Direct edit via Edit Any Attendance permission (${nextSlot})`,
                  verifiedByEngineer: currentUser.name,
                  timestamp: new Date().toISOString(),
                },
              ],
            }
          : r
      )
    );
    addAuditLog(
      'Attendance',
      'Edited Attendance (Engineer Access)',
      id,
      `${currentUser.name} updated ${record.employeeName} (${record.date} · ${nextSlot}) status: ${record.status} → ${status} · OT: ${formatMinutesHM(otCalc.otMinutes)}`
    );
    return {
      success: true,
      message: `Updated ${record.employeeName} (${nextSlot}) status to ${status}${otCalc.otMinutes > 0 ? ` · OT ${formatMinutesHM(otCalc.otMinutes)}` : ''}.`,
    };
  };

  // Manage In / Out Time and auto-calculate OT Hours (anything outside 09:00–17:45 / 21:00–05:45 shift)
  const updateAttendanceInOut = (params: {
    recordId?: string;
    employeeId?: string;
    date?: string;
    shift?: ShiftType;
    inTime: string;
    outTime: string;
    remarks?: string;
  }): { success: boolean; message: string; record?: AttendanceRecord } => {
    if (!hasPermission('MANAGE_ATTENDANCE') && !hasPermission('EDIT_ANY_ATTENDANCE')) {
      return {
        success: false,
        message: 'Permission denied: Requires Attendance Management or Edit Any Attendance access to manage In/Out & OT hours.',
      };
    }

    const cleanIn = params.inTime.trim();
    const cleanOut = params.outTime.trim();
    const existing = params.recordId
      ? attendanceRecords.find((r) => r.id === params.recordId)
      : params.employeeId && params.date
      ? attendanceRecords.find(
          (r) =>
            !r.isDropped &&
            r.employeeId.trim().toLowerCase() === params.employeeId!.trim().toLowerCase() &&
            r.date === params.date
        )
      : undefined;

    if (existing) {
      const effectiveShift: ShiftType = params.shift || existing.shift || 'Day Shift';
      const otCalc = calculateAttendanceOT({
        shift: effectiveShift,
        inTime: cleanIn,
        outTime: cleanOut,
        status: existing.status,
        fallbackScanTime: existing.scanTime,
      });

      const updated: AttendanceRecord = {
        ...existing,
        shift: effectiveShift,
        scanTime: cleanIn || existing.scanTime,
        inTime: cleanIn || undefined,
        outTime: cleanOut || undefined,
        regularMinutes: otCalc.regularMinutes,
        otMinutes: otCalc.otMinutes,
        otHours: otCalc.otHours,
        attendanceCategory: otCalc.otMinutes > 0 ? 'OT' : existing.attendanceCategory || 'General',
        correctionHistory: [
          ...(existing.correctionHistory || []),
          {
            correctedBy: `${currentUser.name} (${currentUser.employeeId})`,
            previousStatus: existing.status,
            newStatus: existing.status,
            reason:
              params.remarks?.trim() ||
              `In/Out updated (${cleanIn || '—'} – ${cleanOut || '—'}) → OT ${formatMinutesHM(otCalc.otMinutes)}`,
            verifiedByEngineer: currentUser.name,
            timestamp: new Date().toISOString(),
          },
        ],
      };

      setAttendanceRecords((prev) => prev.map((r) => (r.id === existing.id ? updated : r)));
      addAuditLog(
        'Attendance',
        'Updated In/Out & OT Hours',
        existing.id,
        `${existing.employeeName} (${existing.employeeId} · ${existing.date}): In ${cleanIn || '—'}, Out ${cleanOut || '—'} → OT ${formatMinutesHM(otCalc.otMinutes)}`
      );
      return {
        success: true,
        record: updated,
        message: `Saved In/Out for ${existing.employeeName} (${cleanIn || '—'} – ${cleanOut || '—'}) → OT: ${formatMinutesHM(otCalc.otMinutes)}.`,
      };
    }

    if (!params.employeeId || !params.date) {
      return { success: false, message: 'Select an employee and date to log In/Out & OT hours.' };
    }

    const employee = employees.find(
      (e) => e.id.trim().toLowerCase() === params.employeeId!.trim().toLowerCase()
    );
    if (!employee) {
      return { success: false, message: 'Employee not found in Equipment Attendance Staff Profiles.' };
    }

    const effectiveShift: ShiftType = params.shift || employee.currentShift || 'Day Shift';
    const otCalc = calculateAttendanceOT({
      shift: effectiveShift,
      inTime: cleanIn,
      outTime: cleanOut,
      status: 'Present',
    });

    const isNight = effectiveShift === 'Night Shift';
    const nextSlot: AttendanceScanSlot = isNight
      ? otCalc.otMinutes > 0
        ? 'Night OT'
        : 'Night General'
      : otCalc.otMinutes > 0
      ? 'Morning OT'
      : 'Day General';

    const newRecord: AttendanceRecord = {
      id: `ot-${Date.now().toString().slice(-6)}-${Math.random().toString(36).slice(2, 5)}`,
      employeeId: employee.id,
      batchCode: getEmployeeBatchCode(employee),
      employeeName: employee.name,
      date: params.date,
      shift: effectiveShift,
      attendanceCategory: otCalc.otMinutes > 0 ? 'OT' : 'General',
      scanSlot: nextSlot,
      scanTime: cleanIn || (isNight ? '21:00' : '09:00'),
      inTime: cleanIn || undefined,
      outTime: cleanOut || undefined,
      regularMinutes: otCalc.regularMinutes,
      otMinutes: otCalc.otMinutes,
      otHours: otCalc.otHours,
      scanMethod: 'Manual',
      area: employee.area,
      line: employee.line,
      shed: employee.shed,
      designation: employee.desig,
      status: 'Present',
      employmentType: employee.employmentType,
      skillLevel: employee.skillLevel,
      markedByUserId: currentUser.id,
      markedByUserName: `${currentUser.name} (${currentUser.employeeId})`,
      timestamp: new Date().toISOString(),
    };

    setAttendanceRecords((prev) => [newRecord, ...prev]);
    addAuditLog(
      'Attendance',
      'Logged In/Out & OT Hours',
      newRecord.id,
      `${employee.name} (${employee.id} · ${params.date}): In ${cleanIn || '—'}, Out ${cleanOut || '—'} → OT ${formatMinutesHM(otCalc.otMinutes)}`
    );
    return {
      success: true,
      record: newRecord,
      message: `Logged In/Out for ${employee.name} (${params.date}) → OT: ${formatMinutesHM(otCalc.otMinutes)}.`,
    };
  };

  // Upsert / Manually Add or Edit Any Attendance record (Strictly gated by EDIT_ANY_ATTENDANCE)
  const upsertManualAttendance = (params: {
    employeeId: string;
    date: string;
    slot: AttendanceScanSlot;
    status: AttendanceStatus;
    scanTime?: string;
    inTime?: string;
    outTime?: string;
    remarks?: string;
  }): { success: boolean; message: string; record?: AttendanceRecord } => {
    if (!hasPermission('EDIT_ANY_ATTENDANCE')) {
      return {
        success: false,
        message: 'Access denied: Only login accounts granted "Edit Any Attendance" by an Engineer can add or edit attendance manually.',
      };
    }

    const cleanEmpId = params.employeeId.trim().toLowerCase();
    const employee = employees.find((e) => e.id.trim().toLowerCase() === cleanEmpId);
    if (!employee) {
      return { success: false, message: 'Equipment staff member not found in Attendance Staff Profiles.' };
    }
    if (employee.isDropped) {
      return { success: false, message: `${employee.name} is marked Dropped / Relieved.` };
    }

    const slotSpec = getWindowSpecBySlot(params.slot);
    const resolvedInTime = (params.inTime ?? params.scanTime)?.trim() || slotSpec.sampleTime24;
    const resolvedOutTime = (params.outTime || '').trim();
    const resolvedTime = params.scanTime?.trim() || resolvedInTime;
    const batchCode = getEmployeeBatchCode(employee);
    const otCalc = calculateAttendanceOT({
      shift: slotSpec.shift,
      inTime: resolvedInTime,
      outTime: resolvedOutTime,
      status: params.status,
      fallbackScanTime: resolvedTime,
      fallbackCategory: slotSpec.category,
    });

    const existing = attendanceRecords.find(
      (r) =>
        r.employeeId.trim().toLowerCase() === cleanEmpId &&
        r.date === params.date &&
        getRecordSlot(r) === params.slot
    );

    if (existing) {
      const updatedRecord: AttendanceRecord = {
        ...existing,
        status: params.status,
        scanTime: resolvedTime,
        inTime: resolvedInTime || undefined,
        outTime: resolvedOutTime || undefined,
        regularMinutes: otCalc.regularMinutes,
        otMinutes: otCalc.otMinutes,
        otHours: otCalc.otHours,
        scanSlot: params.slot,
        shift: slotSpec.shift,
        attendanceCategory: otCalc.otMinutes > 0 ? 'OT' : slotSpec.category,
        correctionHistory: [
          ...(existing.correctionHistory || []),
          {
            correctedBy: `${currentUser.name} (${currentUser.employeeId})`,
            previousStatus: existing.status,
            newStatus: params.status,
            reason: params.remarks?.trim() || 'Direct edit via Edit Any Attendance permission',
            verifiedByEngineer: currentUser.name,
            timestamp: new Date().toISOString(),
          },
        ],
      };

      setAttendanceRecords((prev) => prev.map((r) => (r.id === existing.id ? updatedRecord : r)));
      addAuditLog(
        'Attendance',
        `Edited Any Attendance · ${params.slot}`,
        existing.id,
        `${currentUser.name} edited ${employee.name} (${params.date} · ${params.slot}): ${existing.status} → ${params.status} · In ${resolvedInTime}, Out ${resolvedOutTime || '—'} · OT ${formatMinutesHM(otCalc.otMinutes)}${params.remarks ? ` (${params.remarks})` : ''}`
      );
      return {
        success: true,
        record: updatedRecord,
        message: `Updated ${employee.name} (${params.slot} · ${formatDateDDMMYYYY(params.date)}) to ${params.status}${otCalc.otMinutes > 0 ? ` · OT ${formatMinutesHM(otCalc.otMinutes)}` : ''}.`,
      };
    }

    const newRecord: AttendanceRecord = {
      id: `edt-${Date.now().toString().slice(-6)}-${Math.random().toString(36).slice(2, 5)}`,
      employeeId: employee.id,
      batchCode,
      employeeName: employee.name,
      date: params.date,
      shift: slotSpec.shift,
      attendanceCategory: otCalc.otMinutes > 0 ? 'OT' : slotSpec.category,
      scanSlot: params.slot,
      scanTime: resolvedTime,
      inTime: resolvedInTime || undefined,
      outTime: resolvedOutTime || undefined,
      regularMinutes: otCalc.regularMinutes,
      otMinutes: otCalc.otMinutes,
      otHours: otCalc.otHours,
      scanMethod: 'Manual',
      area: employee.area,
      line: employee.line,
      shed: employee.shed,
      designation: employee.desig,
      status: params.status,
      employmentType: employee.employmentType,
      skillLevel: employee.skillLevel,
      markedByUserId: currentUser.id,
      markedByUserName: `${currentUser.name} (${currentUser.employeeId})`,
      timestamp: new Date().toISOString(),
      correctionHistory: [
        {
          correctedBy: `${currentUser.name} (${currentUser.employeeId})`,
          previousStatus: params.status,
          newStatus: params.status,
          reason: params.remarks?.trim() || 'Added via Edit Any Attendance permission',
          verifiedByEngineer: currentUser.name,
          timestamp: new Date().toISOString(),
        },
      ],
    };

    setAttendanceRecords((prev) => [newRecord, ...prev]);
    addAuditLog(
      'Attendance',
      `Added Attendance (Engineer Access) · ${params.slot}`,
      newRecord.id,
      `${currentUser.name} added ${employee.name} (${params.date} · ${params.slot}) as ${params.status}${params.remarks ? ` (${params.remarks})` : ''}`
    );
    return {
      success: true,
      record: newRecord,
      message: `Saved ${employee.name} (${params.slot} · ${formatDateDDMMYYYY(params.date)}) as ${params.status}.`,
    };
  };

  // Delete attendance record & clean up linked corrections (strictly gated by EDIT_ANY_ATTENDANCE)
  const deleteAttendanceRecord = (id: string): { success: boolean; message: string } => {
    const record = attendanceRecords.find((r) => r.id === id);
    if (!record) return { success: false, message: 'Attendance record not found.' };

    if (!hasPermission('EDIT_ANY_ATTENDANCE')) {
      return {
        success: false,
        message: 'Deletion locked: Only accounts granted "Edit Any Attendance" by an Engineer can delete attendance records.',
      };
    }

    setAttendanceRecords((prev) => prev.filter((r) => r.id !== id));
    setCorrectionRequests((prev) => prev.filter((c) => c.attendanceId !== id));
    addAuditLog(
      'Attendance',
      'Deleted Attendance Record',
      id,
      `Deleted ${getRecordSlot(record)} attendance entry for ${record.employeeName} (${record.employeeId}) on ${record.date}`
    );
    return {
      success: true,
      message: `Deleted ${getRecordSlot(record)} attendance entry for ${record.employeeName} (${record.date}).`,
    };
  };

  // Post-Scan Attendance Reconciliation & Finalization before Excel Export
  // Supports: Leave (raised request / informed), Emergency Leave (informed without request),
  // Absent (did not inform), Suspended, and Drop (relieve employee).
  const finalizeDailyAttendanceBatch = (params: {
    date: string;
    entries: {
      employeeId: string;
      action: 'Leave' | 'Emergency Leave' | 'Absent' | 'Suspended' | 'Drop';
      remarks?: string;
    }[];
  }): {
    success: boolean;
    message: string;
    updatedCount: number;
    droppedCount: number;
    nextRecords: AttendanceRecord[];
  } => {
    const canFinalize =
      hasPermission('MANAGE_ATTENDANCE') ||
      hasPermission('EDIT_ANY_ATTENDANCE');

    if (!canFinalize) {
      return {
        success: false,
        message: 'Access denied: Attendance access is required to finalize daily statuses.',
        updatedCount: 0,
        droppedCount: 0,
        nextRecords: attendanceRecords,
      };
    }

    if (!params.entries.length) {
      return {
        success: true,
        message: 'No changes to apply.',
        updatedCount: 0,
        droppedCount: 0,
        nextRecords: attendanceRecords,
      };
    }

    const nowIso = new Date().toISOString();
    const dropDate = getLocalTodayDate();
    const droppedMap = new Map<string, string>(); // lowerEmpId -> reason
    let nextRecords = [...attendanceRecords];
    let updatedCount = 0;
    let droppedCount = 0;

    params.entries.forEach((entry, idx) => {
      const cleanId = entry.employeeId.trim().toLowerCase();
      const emp = employees.find((e) => e.id.trim().toLowerCase() === cleanId);
      if (!emp) return;

      if (entry.action === 'Drop') {
        const reason = entry.remarks?.trim() || 'Dropped during post-scan attendance finalization';
        droppedMap.set(cleanId, reason);
        nextRecords = nextRecords.map((r) =>
          r.employeeId.trim().toLowerCase() === cleanId ? { ...r, isDropped: true } : r
        );
        droppedCount += 1;
        return;
      }

      const targetStatus: AttendanceStatus = entry.action;
      const defaultRemark =
        targetStatus === 'Leave'
          ? 'Leave request raised / informed'
          : targetStatus === 'Emergency Leave'
          ? 'Informed verbally without leave request (Emergency Leave)'
          : targetStatus === 'Suspended'
          ? 'Marked Suspended during attendance finalization'
          : 'Uninformed absence — marked Absent';
      const finalRemarks = entry.remarks?.trim() || defaultRemark;

      const existingIdx = nextRecords.findIndex(
        (r) =>
          !r.isDropped &&
          r.employeeId.trim().toLowerCase() === cleanId &&
          r.date === params.date
      );

      if (existingIdx >= 0) {
        const existing = nextRecords[existingIdx];
        // Update all records for that employee on that date so there's no conflicting Present + Absent
        nextRecords = nextRecords.map((r) => {
          if (!r.isDropped && r.employeeId.trim().toLowerCase() === cleanId && r.date === params.date) {
            return {
              ...r,
              status: targetStatus,
              remarks: finalRemarks,
              regularMinutes: 0,
              otMinutes: 0,
              otHours: 0,
              correctionHistory: [
                ...(r.correctionHistory || []),
                {
                  correctedBy: `${currentUser.name} (${currentUser.employeeId})`,
                  previousStatus: r.status,
                  newStatus: targetStatus,
                  reason: finalRemarks,
                  verifiedByEngineer: currentUser.name,
                  timestamp: nowIso,
                },
              ],
            };
          }
          return r;
        });
        if (existing) updatedCount += 1;
      } else {
        const isNight = emp.currentShift === 'Night Shift';
        const slot: AttendanceScanSlot = isNight ? 'Night General' : 'Day General';
        const newRec: AttendanceRecord = {
          id: `fin-${Date.now().toString().slice(-6)}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
          employeeId: emp.id,
          batchCode: getEmployeeBatchCode(emp),
          employeeName: emp.name,
          date: params.date,
          shift: emp.currentShift || 'Day Shift',
          attendanceCategory: 'General',
          scanSlot: slot,
          scanMethod: 'Manual',
          regularMinutes: 0,
          otMinutes: 0,
          otHours: 0,
          area: emp.area,
          line: emp.line,
          shed: emp.shed,
          designation: emp.desig,
          status: targetStatus,
          remarks: finalRemarks,
          employmentType: emp.employmentType,
          skillLevel: emp.skillLevel,
          markedByUserId: currentUser.id,
          markedByUserName: `${currentUser.name} (${currentUser.employeeId})`,
          timestamp: nowIso,
        };
        nextRecords = [newRec, ...nextRecords];
        updatedCount += 1;
      }
    });

    if (droppedMap.size > 0) {
      setEmployees((prev) =>
        prev.map((e) => {
          const reason = droppedMap.get(e.id.trim().toLowerCase());
          if (!reason) return e;
          return {
            ...e,
            isDropped: true,
            dropReason: reason,
            droppedDate: dropDate,
          };
        })
      );
    }

    setAttendanceRecords(nextRecords);
    addAuditLog(
      'Attendance',
      'Finalized Post-Scan Attendance Batch',
      params.date,
      `${currentUser.name} finalized ${updatedCount} attendance status(es) and dropped ${droppedCount} staff member(s) for ${formatDateDDMMYYYY(params.date)}`
    );

    const parts: string[] = [];
    if (updatedCount > 0) parts.push(`${updatedCount} attendance status(es) updated`);
    if (droppedCount > 0) parts.push(`${droppedCount} staff marked Dropped`);
    return {
      success: true,
      message: `Finalized ${formatDateDDMMYYYY(params.date)}: ${parts.join(', ')}.`,
      updatedCount,
      droppedCount,
      nextRecords,
    };
  };

  // Shift Rotation (Store Keeper and Equipment Incharge manually rotate shift every 2 weeks)
  const rotateEmployeeShift = (employeeId: string, newShift: ShiftType, reason: string, targetDate?: string) => {
    const cleanEmpId = employeeId.trim().toLowerCase();
    setEmployees((prev) =>
      prev.map((e) => (e.id.trim().toLowerCase() === cleanEmpId ? { ...e, currentShift: newShift } : e))
    );
    const todayStr = getLocalTodayDate();
    setAttendanceRecords((prev) =>
      prev.map((r) =>
        r.employeeId.trim().toLowerCase() === cleanEmpId &&
        (r.date === todayStr || (targetDate ? r.date === targetDate : false))
          ? { ...r, shift: newShift }
          : r
      )
    );
    addAuditLog('Attendance', 'Rotated Employee Shift', employeeId, `Rotated employee to ${newShift}. Reason: ${reason}`);
  };

  // Leave Applications (Line Engineer asks leave, approved by Incharge & Manager)
  const applyLeave = (appData: Omit<LeaveApplication, 'id' | 'appliedAt' | 'status'>) => {
    const newLeave: LeaveApplication = {
      ...appData,
      id: `LEV-2026-${String(leaveApplications.length + 1).padStart(3, '0')}`,
      appliedAt: new Date().toISOString(),
      status: 'Pending Incharge Approval',
    };
    setLeaveApplications((prev) => [newLeave, ...prev]);
    addAuditLog('Leaves', 'Applied for Leave', newLeave.id, `${appData.employeeName} applied for ${appData.leaveType} (${appData.startDate} to ${appData.endDate})`);
  };

  const approveLeaveIncharge = (id: string, approved: boolean, remarks: string) => {
    setLeaveApplications((prev) =>
      prev.map((l) => {
        if (l.id === id) {
          const nextStatus = approved ? 'Pending Manager Approval' : 'Rejected';
          return {
            ...l,
            status: nextStatus,
            reviewedByIncharge: currentUser.name,
            inchargeApprovalRemarks: remarks,
          };
        }
        return l;
      })
    );
    addAuditLog('Leaves', approved ? 'Incharge Approved Leave' : 'Incharge Rejected Leave', id, remarks);
  };

  const approveLeaveManager = (id: string, approved: boolean, remarks: string) => {
    setLeaveApplications((prev) =>
      prev.map((l) => {
        if (l.id === id) {
          const nextStatus = approved ? 'Approved' : 'Rejected';
          return {
            ...l,
            status: nextStatus,
            reviewedByManager: currentUser.name,
            managerApprovalRemarks: remarks,
          };
        }
        return l;
      })
    );
    addAuditLog('Leaves', approved ? 'Manager Approved Leave' : 'Manager Rejected Leave', id, remarks);
  };

  const requestAttendanceCorrection = (reqData: Omit<AttendanceCorrectionRequest, 'id' | 'requestedAt' | 'status'>) => {
    const newReq: AttendanceCorrectionRequest = {
      ...reqData,
      id: `COR-${Date.now().toString().slice(-5)}`,
      requestedAt: new Date().toISOString(),
      status: 'Pending Verification',
    };
    setCorrectionRequests((prev) => [newReq, ...prev]);
    addAuditLog('Attendance', 'Attendance Correction Requested', newReq.id, `Correction for ${reqData.employeeName} (${reqData.currentStatus} -> ${reqData.requestedStatus})`);
  };

  const verifyAttendanceCorrection = (reqId: string, approved: boolean, remarks: string) => {
    const target = correctionRequests.find((c) => c.id === reqId);
    if (!target) return;

    if (approved) {
      setAttendanceRecords((prev) =>
        prev.map((rec) => {
          if (rec.id === target.attendanceId || (rec.employeeId === target.employeeId && rec.date === target.date && rec.shift === target.shift)) {
            const history = rec.correctionHistory || [];
            return {
              ...rec,
              status: target.requestedStatus,
              correctionHistory: [
                ...history,
                {
                  correctedBy: target.requestedBy,
                  previousStatus: rec.status,
                  newStatus: target.requestedStatus,
                  reason: target.reason,
                  verifiedByEngineer: currentUser.name,
                  timestamp: new Date().toISOString(),
                },
              ],
            };
          }
          return rec;
        })
      );
    }

    setCorrectionRequests((prev) =>
      prev.map((c) =>
        c.id === reqId
          ? {
              ...c,
              status: approved ? 'Approved' : 'Rejected',
              verifiedByEngineer: currentUser.name,
              decisionRemarks: remarks,
            }
          : c
      )
    );

    addAuditLog(
      'Attendance',
      approved ? 'Engineer Verified Attendance Correction' : 'Engineer Rejected Attendance Correction',
      reqId,
      `Decision by ${currentUser.name}: ${remarks}`
    );
  };

  // RCA
  const addRCACase = (rcaData: Omit<RCACase, 'id'>) => {
    const rcaId = `RCA-2026-${String(rcaCases.length + 15).padStart(4, '0')}`;
    const newCase: RCACase = {
      ...rcaData,
      id: rcaId,
    };
    setRcaCases((prev) => [newCase, ...prev]);
    addAuditLog('RCA', 'Created RCA Case', rcaId, `Root cause study on ${rcaData.model} (${rcaData.failureCategory})`);
  };

  const updateRCACase = (id: string, updates: Partial<RCACase>) => {
    setRcaCases((prev) =>
      prev.map((r) => {
        if (r.id === id) {
          addAuditLog('RCA', 'Updated RCA Case', id, `Updated RCA findings`);
          return { ...r, ...updates };
        }
        return r;
      })
    );
  };

  // Workorders: Serial Lookup & Excel Import
  const addWorkorder = (woData: Omit<Workorder, 'id' | 'entryDateTime' | 'suggestions' | 'auditHistory'>) => {
    const woId = `WO-2026-${String(workorders.length + 8803).padStart(4, '0')}`;
    const now = new Date().toISOString();

    if (woData.isLatest) {
      setWorkorders((prev) => prev.map((w) => (w.modelNumber === woData.modelNumber ? { ...w, isLatest: false } : w)));
    }

    const newWo: Workorder = {
      ...woData,
      id: woId,
      entryDateTime: now,
      suggestions: [],
      auditHistory: [
        {
          modifiedBy: currentUser.name,
          timestamp: now,
          details: `Workorder opened for ${woData.modelNumber} on ${woData.line} in ${woData.shed}`,
        },
      ],
    };

    setWorkorders((prev) => [newWo, ...prev]);
    addAuditLog('Workorders', 'Created Workorder', woId, `WO ${newWo.workorderNumber} for ${woData.modelNumber}`);
  };

  const updateWorkorder = (id: string, updates: Partial<Workorder>) => {
    setWorkorders((prev) =>
      prev.map((wo) => {
        if (wo.id === id) {
          const audit = wo.auditHistory || [];
          return {
            ...wo,
            ...updates,
            auditHistory: [
              ...audit,
              {
                modifiedBy: currentUser.name,
                timestamp: new Date().toISOString(),
                details: `Updated parameters by ${currentUser.name}`,
              },
            ],
          };
        }
        return wo;
      })
    );
  };

  const addWorkorderSuggestion = (woId: string, comment: string) => {
    setWorkorders((prev) =>
      prev.map((wo) => {
        if (wo.id === woId) {
          const newSug = {
            id: `sug-${Date.now()}`,
            authorName: currentUser.name,
            authorRole: currentUser.role,
            comment,
            timestamp: new Date().toISOString(),
          };
          return { ...wo, suggestions: [...wo.suggestions, newSug] };
        }
        return wo;
      })
    );
    addAuditLog('Workorders', 'Added Suggestion', woId, `Suggestion by ${currentUser.name}: ${comment.slice(0, 40)}...`);
  };

  const lookupWorkorder = (serialNumber: string): Workorder | undefined => {
    const cleanSN = serialNumber.trim().toUpperCase();
    return workorders.find(
      (w) =>
        (w.serialNumbers && w.serialNumbers.some((s) => s.toUpperCase() === cleanSN)) ||
        w.workorderNumber.toUpperCase() === cleanSN
    );
  };

  const importWorkorders = (imported: Omit<Workorder, 'id' | 'entryDateTime' | 'suggestions' | 'auditHistory'>[]) => {
    const now = new Date().toISOString();
    const mapped: Workorder[] = imported.map((w, idx) => ({
      ...w,
      id: `WO-IMP-${Date.now().toString().slice(-4)}-${idx + 1}`,
      entryDateTime: now,
      suggestions: [],
      auditHistory: [
        {
          modifiedBy: currentUser.name,
          timestamp: now,
          details: `Imported via Excel spreadsheet`,
        },
      ],
    }));
    setWorkorders((prev) => [...mapped, ...prev]);
    addAuditLog('Workorders', 'Imported Excel Workorders', `BATCH-${mapped.length}`, `Imported ${mapped.length} workorders with serial numbers`);
  };

  // Inventory
  const setCategoryApprovalPolicy = (categoryName: string, policy: CategoryApprovalPolicy) => {
    const norm = normalizeCategoryKey(categoryName);
    if (!norm) return;
    const nextOverrides: Record<string, CategoryApprovalPolicy> = {
      ...categoryApprovalPolicies,
      [norm]: policy,
    };
    setCategoryApprovalPolicies(nextOverrides);

    // Automatically re-sync active Pending Store Review requests' approvalPolicy & priority
    setRequests((prev) =>
      prev.map((req) => {
        if (req.status !== 'Pending Store Review') return req;
        const itemCats = (req.items && req.items.length > 0
          ? req.items
          : [{ materialCode: req.materialCode || '', category: '' }]
        ).map((it: any) => {
          const matched = inventory.find(
            (inv) => inv.materialCode.trim().toLowerCase() === (it.materialCode || '').trim().toLowerCase()
          );
          return it.category || matched?.category || '';
        });
        const evalRes = evaluateCategoriesPolicy(itemCats, nextOverrides);
        const nextEqReq =
          evalRes.effectivePolicy === 'mandatory'
            ? true
            : evalRes.effectivePolicy === 'optional'
            ? Boolean(req.eqManagerPermissionRequested)
            : false;
        const nextPriority = resolvePriorityForPolicy(evalRes.effectivePolicy, nextEqReq);
        if (
          req.approvalPolicy === evalRes.effectivePolicy &&
          req.priority === nextPriority &&
          Boolean(req.eqManagerPermissionRequested) === nextEqReq
        ) {
          return req;
        }
        return {
          ...req,
          approvalPolicy: evalRes.effectivePolicy,
          eqManagerPermissionRequested: nextEqReq,
          priority: nextPriority,
        };
      })
    );

    const autoPriority = resolvePriorityForPolicy(policy, false);
    addAuditLog(
      'Inventory',
      'Updated Category Permission Rule',
      categoryName,
      `Set EQ Manager permission rule for "${categoryName}" to ${policy.toUpperCase()} (Auto Priority: ${
        policy === 'optional' ? 'Normal / Critical' : autoPriority
      })`
    );
  };

  const addInventoryCategory = (categoryName: string, policy?: CategoryApprovalPolicy) => {
    const trimmed = categoryName.trim();
    if (!trimmed) return;
    setInventoryCategories((prev) => {
      if (prev.some((c) => c.toLowerCase() === trimmed.toLowerCase())) return prev;
      return [...prev, trimmed];
    });
    if (policy) {
      const norm = normalizeCategoryKey(trimmed);
      setCategoryApprovalPolicies((prev) => ({ ...prev, [norm]: policy }));
    }
    const effective = policy || resolveCategoryPolicy(trimmed, categoryApprovalPolicies);
    addAuditLog(
      'Inventory',
      'Added Inventory Category',
      trimmed,
      `Added manual inventory category "${trimmed}" (EQ Manager Permission: ${effective.toUpperCase()})`
    );
  };

  const removeInventoryCategory = (categoryName: string) => {
    setInventoryCategories((prev) => prev.filter((c) => c !== categoryName));
    const norm = normalizeCategoryKey(categoryName);
    setCategoryApprovalPolicies((prev) => {
      const next = { ...prev };
      delete next[categoryName];
      delete next[norm];
      return next;
    });
    addAuditLog('Inventory', 'Removed Inventory Category', categoryName, `Removed manual inventory category "${categoryName}"`);
  };

  const addInventoryItem = (itemData: Omit<InventoryItem, 'id' | 'currentStock'>) => {
    const cleanCategory = itemData.category.trim();
    if (cleanCategory) {
      setInventoryCategories((prev) =>
        prev.some((c) => c.toLowerCase() === cleanCategory.toLowerCase()) ? prev : [...prev, cleanCategory]
      );
    }
    const newItem: InventoryItem = {
      ...itemData,
      sapCode: itemData.sapCode?.trim() || undefined,
      unitCost:
        itemData.unitCost !== undefined && Number.isFinite(Number(itemData.unitCost))
          ? Math.max(0, Number(itemData.unitCost))
          : undefined,
      category: cleanCategory || 'Uncategorized',
      id: `inv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      currentStock: itemData.openingStock + itemData.receivedStock - itemData.issuedStock,
    };
    setInventory((prev) => [...prev, newItem]);
    addAuditLog(
      'Inventory',
      'Created Material Master',
      newItem.materialCode,
      `Added ${newItem.materialName} (${newItem.category})${newItem.sapCode ? ` · SAP: ${newItem.sapCode}` : ''}${
        newItem.unitCost !== undefined ? ` · Unit Cost: ₹${newItem.unitCost}` : ''
      }`
    );
  };

  const updateInventoryItem = (id: string, updates: Partial<InventoryItem>) => {
    const cleanCategory = updates.category?.trim();
    if (cleanCategory) {
      setInventoryCategories((prev) =>
        prev.some((c) => c.toLowerCase() === cleanCategory.toLowerCase()) ? prev : [...prev, cleanCategory]
      );
    }
    setInventory((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const nextOpening = updates.openingStock !== undefined ? updates.openingStock : item.openingStock;
        const nextReceived = updates.receivedStock !== undefined ? updates.receivedStock : item.receivedStock;
        const nextIssued = updates.issuedStock !== undefined ? updates.issuedStock : item.issuedStock;
        const nextCurrent =
          updates.currentStock !== undefined
            ? updates.currentStock
            : updates.openingStock !== undefined ||
              updates.receivedStock !== undefined ||
              updates.issuedStock !== undefined
            ? Math.max(0, nextOpening + nextReceived - nextIssued)
            : item.currentStock;
        const updated: InventoryItem = {
          ...item,
          ...updates,
          sapCode:
            updates.sapCode !== undefined
              ? updates.sapCode.trim() || undefined
              : item.sapCode,
          unitCost:
            updates.unitCost !== undefined
              ? Number.isFinite(Number(updates.unitCost))
                ? Math.max(0, Number(updates.unitCost))
                : undefined
              : item.unitCost,
          category: cleanCategory || item.category,
          openingStock: nextOpening,
          receivedStock: nextReceived,
          issuedStock: nextIssued,
          currentStock: nextCurrent,
        };
        addAuditLog(
          'Inventory',
          'Updated Material Master',
          updated.materialCode,
          `Updated ${updated.materialName}${updated.sapCode ? ` · SAP: ${updated.sapCode}` : ''}${
            updated.unitCost !== undefined ? ` · Unit Cost: ₹${updated.unitCost}` : ''
          }`
        );
        return updated;
      })
    );
  };

  const deleteInventoryItem = (id: string) => {
    const target = inventory.find((item) => item.id === id);
    if (!target) return;
    setInventory((prev) => prev.filter((item) => item.id !== id));
    addAuditLog(
      'Inventory',
      'Deleted Material Master',
      target.materialCode,
      `Deleted ${target.materialName} (${target.category})${
        target.sapCode ? ` · SAP: ${target.sapCode}` : ''
      } · Stock at deletion: ${target.currentStock} ${target.unit}`
    );
  };

  const deleteInventoryItems = (ids: string[]): number => {
    if (!ids || ids.length === 0) return 0;
    const idSet = new Set(ids);
    const targets = inventory.filter((item) => idSet.has(item.id));
    if (targets.length === 0) return 0;
    setInventory((prev) => prev.filter((item) => !idSet.has(item.id)));
    addAuditLog(
      'Inventory',
      'Bulk Deleted Material Master',
      `${targets.length} SKUs`,
      `Deleted ${targets.length} material(s) from Stock Master: ${targets
        .slice(0, 8)
        .map((t) => t.materialCode)
        .join(', ')}${targets.length > 8 ? ` +${targets.length - 8} more` : ''}`
    );
    return targets.length;
  };

  // Import Stock Master via Excel: detects existing materials (by Material Code, SAP Code, or Material Name)
  // and ADDS incoming stock to them; creates new Stock Master items for unmatched rows.
  const importInventoryMasterExcel = (
    rows: StockMasterExcelRow[],
    options?: { sourceFileName?: string; logLedgerReceipts?: boolean }
  ): { createdCount: number; updatedCount: number; totalQtyAdded: number } => {
    const sourceFile = options?.sourceFileName || 'Excel Sheet';
    const logLedgerReceipts = options?.logLedgerReceipts !== false;

    const updatedInventory = [...inventory];
    const discoveredCategories = new Set<string>(inventoryCategories);
    const newLedgerTxns: StockTransaction[] = [];

    let createdCount = 0;
    let updatedCount = 0;
    let totalQtyAdded = 0;

    const todayStr = getLocalTodayDate();
    const monthStr = formatLedgerMonth(todayStr);
    const shiftStr = detectCurrentShiftLabel();
    const nowIso = new Date().toISOString();
    const givenByLabel = formatUserGivenBy(currentUser);

    rows.forEach((raw, idx) => {
      const cleanCode = (raw.materialCode || '').trim();
      const cleanSap = (raw.sapCode || '').trim();
      const cleanName = (raw.materialName || '').trim();
      const cleanSpec = (raw.specification || '').trim();
      const cleanCat = (raw.category || '').trim();
      const cleanUnit = (raw.unit || '').trim() || 'PCS';
      const cleanRack = (raw.rackLocation || '').trim();
      const addQty = Math.max(0, Number(raw.qty) || 0);
      const parsedCost =
        raw.unitCost !== undefined && Number.isFinite(Number(raw.unitCost))
          ? Math.max(0, Number(raw.unitCost))
          : undefined;
      const parsedMin =
        raw.minimumStock !== undefined && Number.isFinite(Number(raw.minimumStock))
          ? Math.max(0, Number(raw.minimumStock))
          : undefined;

      if (!cleanCode && !cleanSap && !cleanName) return;

      if (cleanCat) {
        const existsCat = Array.from(discoveredCategories).some(
          (c) => c.toLowerCase() === cleanCat.toLowerCase()
        );
        if (!existsCat) discoveredCategories.add(cleanCat);
      }

      // Detect existing material: explicit/AI matchedInventoryId first, then Material Code, SAP Code, or exact Material Name
      const matchIndex =
        raw.matchedInventoryId === '__FORCE_NEW__'
          ? -1
          : updatedInventory.findIndex((inv) => {
              if (raw.matchedInventoryId && inv.id === raw.matchedInventoryId) {
                return true;
              }
              if (cleanCode && inv.materialCode.trim().toLowerCase() === cleanCode.toLowerCase()) {
                return true;
              }
              if (
                cleanSap &&
                inv.sapCode &&
                inv.sapCode.trim().toLowerCase() === cleanSap.toLowerCase()
              ) {
                return true;
              }
              if (cleanName && inv.materialName.trim().toLowerCase() === cleanName.toLowerCase()) {
                return true;
              }
              return false;
            });

      if (matchIndex >= 0) {
        const existing = updatedInventory[matchIndex];
        const nextReceived = existing.receivedStock + addQty;
        const nextCurrent = existing.currentStock + addQty;
        const merged: InventoryItem = {
          ...existing,
          sapCode: cleanSap || existing.sapCode,
          specification: cleanSpec || existing.specification,
          category: cleanCat || existing.category,
          unit: raw.unit?.trim() || existing.unit,
          unitCost: parsedCost !== undefined ? parsedCost : existing.unitCost,
          minimumStock: parsedMin !== undefined ? parsedMin : existing.minimumStock,
          rackLocation: cleanRack || existing.rackLocation,
          receivedStock: nextReceived,
          currentStock: nextCurrent,
        };
        updatedInventory[matchIndex] = merged;
        updatedCount += 1;
        totalQtyAdded += addQty;

        if (logLedgerReceipts && addQty > 0) {
          newLedgerTxns.push({
            id: `TXN-IMP-${todayStr.replace(/-/g, '')}-${Date.now().toString().slice(-4)}-${idx}`,
            transactionDate: todayStr,
            month: monthStr,
            shift: shiftStr,
            materialCode: merged.materialCode,
            materialName: merged.materialName,
            specification: merged.specification || '-',
            classification: merged.category || '-',
            transactionType: 'Receipt',
            movement: 'In',
            quantity: addQty,
            unit: merged.unit || 'PCS',
            balanceAfter: nextCurrent,
            newOrReplacement: 'New',
            status: 'Received',
            area: merged.rackLocation || 'Central Store',
            department: 'Equipment',
            applicant: currentUser.name,
            recipientName: currentUser.name,
            storeKeeperName: currentUser.name,
            givenBy: givenByLabel,
            givenByEmployeeId: currentUser.employeeId,
            givenByRole: currentUser.role,
            timestamp: nowIso,
            remarks: `Stock Master Excel Import (${sourceFile}) — Detected existing item & added +${addQty} ${merged.unit}`,
          });
        }
      } else {
        const resolvedCode = cleanCode || cleanSap || `CP-MAT-${Date.now().toString().slice(-4)}${idx}`;
        const resolvedName = cleanName || resolvedCode;
        const newItem: InventoryItem = {
          id: `inv-${Date.now().toString().slice(-4)}-${idx}`,
          materialCode: resolvedCode,
          sapCode: cleanSap || undefined,
          materialName: resolvedName,
          specification: cleanSpec || undefined,
          category: cleanCat || 'Uncategorized',
          unit: cleanUnit,
          openingStock: addQty,
          receivedStock: 0,
          issuedStock: 0,
          currentStock: addQty,
          minimumStock: parsedMin !== undefined ? parsedMin : 10,
          unitCost: parsedCost,
          rackLocation: cleanRack || 'Central Store',
        };
        updatedInventory.push(newItem);
        createdCount += 1;
        totalQtyAdded += addQty;

        if (logLedgerReceipts && addQty > 0) {
          newLedgerTxns.push({
            id: `TXN-NEW-${todayStr.replace(/-/g, '')}-${Date.now().toString().slice(-4)}-${idx}`,
            transactionDate: todayStr,
            month: monthStr,
            shift: shiftStr,
            materialCode: newItem.materialCode,
            materialName: newItem.materialName,
            specification: newItem.specification || '-',
            classification: newItem.category || '-',
            transactionType: 'Receipt',
            movement: 'In',
            quantity: addQty,
            unit: newItem.unit || 'PCS',
            balanceAfter: newItem.currentStock,
            newOrReplacement: 'New',
            status: 'Received',
            area: newItem.rackLocation || 'Central Store',
            department: 'Equipment',
            applicant: currentUser.name,
            recipientName: currentUser.name,
            storeKeeperName: currentUser.name,
            givenBy: givenByLabel,
            givenByEmployeeId: currentUser.employeeId,
            givenByRole: currentUser.role,
            timestamp: nowIso,
            remarks: `Stock Master Excel Import (${sourceFile}) — New part created with opening stock ${addQty} ${newItem.unit}`,
          });
        }
      }
    });

    setInventory(updatedInventory);
    setInventoryCategories(Array.from(discoveredCategories));
    if (newLedgerTxns.length > 0) {
      setTransactions((prev) => [...newLedgerTxns, ...prev]);
    }

    addAuditLog(
      'Inventory',
      'Imported Stock Master Excel',
      sourceFile,
      `Processed ${rows.length} row(s) from ${sourceFile}: ${createdCount} new part(s) created, ${updatedCount} existing part(s) detected & stock added (+${totalQtyAdded} total units).`
    );

    return { createdCount, updatedCount, totalQtyAdded };
  };

  const adjustInventoryStock = (materialCode: string, qtyDelta: number, reason: string) => {
    const item = inventory.find((i) => i.materialCode === materialCode);
    if (!item) return;

    const newStock = Math.max(0, item.currentStock + qtyDelta);
    setInventory((prev) =>
      prev.map((i) => (i.materialCode === materialCode ? { ...i, currentStock: newStock } : i))
    );

    const todayStr = getLocalTodayDate();
    const txn: StockTransaction = {
      id: `TXN-${Date.now().toString().slice(-6)}`,
      transactionDate: todayStr,
      month: formatLedgerMonth(todayStr),
      shift: detectCurrentShiftLabel(),
      materialCode,
      materialName: item.materialName,
      specification: item.specification || '-',
      classification: item.category || 'Uncategorized',
      transactionType: 'Adjustment',
      movement: qtyDelta >= 0 ? 'In' : 'Out',
      quantity: Math.abs(qtyDelta),
      unit: item.unit || 'PCS',
      balanceAfter: newStock,
      newOrReplacement: 'N/A',
      status: 'Completed',
      area: item.rackLocation || 'Central Store',
      department: currentUser.department || 'Equipment',
      applicant: currentUser.name,
      storeKeeperName: currentUser.name,
      timestamp: new Date().toISOString(),
      remarks: `Manual Stock Adjustment (${qtyDelta >= 0 ? '+' : ''}${qtyDelta}): ${reason}`,
    };
    setTransactions((prev) => [txn, ...prev]);
    addAuditLog('Inventory', 'Adjusted Stock Balance', materialCode, `Stock changed by ${qtyDelta} to ${newStock}. Reason: ${reason}`);
  };

  const addStockTransaction = (entry: Omit<StockTransaction, 'id' | 'timestamp' | 'storeKeeperName'>) => {
    const cleanCode = entry.materialCode.trim();
    const matchedItem = inventory.find(
      (i) => i.materialCode.trim().toLowerCase() === cleanCode.toLowerCase()
    );
    const movement: 'In' | 'Out' | 'Adjustment' =
      entry.movement ||
      (entry.transactionType === 'Receipt'
        ? 'In'
        : entry.transactionType === 'Issue'
        ? 'Out'
        : 'Adjustment');
    const qty = Math.max(0, Number(entry.quantity) || 0);

    const cleanClassification = (entry.classification || matchedItem?.category || '').trim();
    const catPolicy = resolveCategoryPolicy(cleanClassification, categoryApprovalPolicies);
    const isEqManagerAuthority =
      hasPermission('MANAGER_APPROVAL') || hasPermission('EQUIPMENT_INCHARGE_APPROVAL');

    // Determine if this Outward ledger entry must wait for EQ Manager permission
    let finalStatus = entry.status?.trim() || (movement === 'In' ? 'Received' : 'Issued');
    let eqApprovalStatus: StockTransaction['eqManagerApprovalStatus'] =
      entry.eqManagerApprovalStatus || 'Not Required';
    let eqApprovedBy = entry.eqManagerApprovedBy;

    if (movement === 'Out') {
      const explicitPending =
        finalStatus === 'Pending EQ Manager' ||
        entry.eqManagerApprovalStatus === 'Pending EQ Manager';
      if (catPolicy === 'mandatory') {
        if (isEqManagerAuthority && !explicitPending) {
          eqApprovalStatus = 'Approved by EQ Manager';
          eqApprovedBy = currentUser.name;
          finalStatus = finalStatus === 'Pending EQ Manager' ? 'Issued' : finalStatus;
        } else {
          eqApprovalStatus = 'Pending EQ Manager';
          finalStatus = 'Pending EQ Manager';
        }
      } else if (catPolicy === 'optional') {
        if (explicitPending) {
          eqApprovalStatus = 'Pending EQ Manager';
          finalStatus = 'Pending EQ Manager';
        } else {
          eqApprovalStatus = 'Not Required';
        }
      } else {
        eqApprovalStatus = 'Not Required';
      }
    }

    const isPendingHold = finalStatus === 'Pending EQ Manager';

    let computedBalance = entry.balanceAfter;
    if (matchedItem) {
      if (isPendingHold) {
        // Hold stock deduction until EQ Manager approves
        computedBalance = matchedItem.currentStock;
      } else {
        const delta = movement === 'In' ? qty : movement === 'Out' ? -qty : 0;
        const newCurrent = Math.max(0, matchedItem.currentStock + delta);
        const newReceived = movement === 'In' ? matchedItem.receivedStock + qty : matchedItem.receivedStock;
        const newIssued = movement === 'Out' ? matchedItem.issuedStock + qty : matchedItem.issuedStock;
        computedBalance = newCurrent;
        setInventory((prev) =>
          prev.map((i) =>
            i.id === matchedItem.id
              ? {
                  ...i,
                  currentStock: newCurrent,
                  receivedStock: newReceived,
                  issuedStock: newIssued,
                }
              : i
          )
        );
      }
    }

    if (cleanClassification) {
      setInventoryCategories((prev) =>
        prev.some((c) => c.toLowerCase() === cleanClassification.toLowerCase())
          ? prev
          : [...prev, cleanClassification]
      );
    }

    const txDate = entry.transactionDate || getLocalTodayDate();
    const newTxn: StockTransaction = {
      ...entry,
      id: `TXN-${txDate.replace(/-/g, '')}-${Date.now().toString().slice(-4)}`,
      transactionDate: txDate,
      month: entry.month?.trim() || formatLedgerMonth(txDate),
      shift: entry.shift?.trim() || detectCurrentShiftLabel(),
      materialCode: cleanCode,
      materialName: entry.materialName.trim() || matchedItem?.materialName || cleanCode,
      specification: entry.specification?.trim() || matchedItem?.specification || '-',
      classification: cleanClassification || '-',
      transactionType: movement === 'In' ? 'Receipt' : movement === 'Out' ? 'Issue' : 'Adjustment',
      movement,
      quantity: qty,
      unit: entry.unit?.trim() || matchedItem?.unit || 'PCS',
      balanceAfter: Number.isFinite(computedBalance) ? computedBalance : 0,
      newOrReplacement: entry.newOrReplacement?.trim() || (movement === 'In' ? 'New' : 'Replacement'),
      status: finalStatus,
      eqManagerApprovalStatus: eqApprovalStatus,
      eqManagerApprovedBy: eqApprovedBy,
      area: entry.area?.trim() || matchedItem?.rackLocation || 'Central Store',
      department: entry.department?.trim() || 'Equipment',
      applicant: entry.applicant?.trim() || entry.recipientName?.trim() || currentUser.name,
      recipientName: entry.applicant?.trim() || entry.recipientName?.trim() || currentUser.name,
      storeKeeperName: currentUser.name,
      givenBy: entry.givenBy?.trim() || formatUserGivenBy(currentUser),
      givenByEmployeeId: entry.givenByEmployeeId || currentUser.employeeId,
      givenByRole: entry.givenByRole || currentUser.role,
      timestamp: new Date().toISOString(),
      remarks: entry.remarks || `${movement} ledger entry (${qty} ${entry.unit || 'PCS'})`,
    };

    setTransactions((prev) => [newTxn, ...prev]);
    addAuditLog(
      'Inventory',
      isPendingHold ? 'Store Ledger Pending EQ Manager' : `Store Ledger ${movement}`,
      newTxn.materialCode,
      `Recorded ${movement} of ${newTxn.quantity} ${newTxn.unit} (${newTxn.materialName}) · Class: ${newTxn.classification} · Status: ${newTxn.status} · Applicant: ${newTxn.applicant} · Given By: ${newTxn.givenBy}`
    );
  };

  const approveLedgerEntryByEqManager = (
    id: string,
    approved: boolean,
    remarks?: string
  ): { success: boolean; message: string } => {
    if (!hasPermission('MANAGER_APPROVAL') && !hasPermission('EQUIPMENT_INCHARGE_APPROVAL')) {
      return {
        success: false,
        message: 'Only Equipment Manager / Equipment Incharge / Super Admin can approve Store Ledger permission holds.',
      };
    }

    const target = transactions.find((t) => t.id === id);
    if (!target) {
      return { success: false, message: 'Ledger entry not found.' };
    }

    let updatedBalance = target.balanceAfter;
    if (approved && target.status === 'Pending EQ Manager' && target.movement === 'Out') {
      const matchedItem = inventory.find(
        (i) => i.materialCode.trim().toLowerCase() === target.materialCode.trim().toLowerCase()
      );
      if (matchedItem) {
        if (matchedItem.currentStock < target.quantity) {
          return {
            success: false,
            message: `Insufficient stock for ${matchedItem.materialCode} (Available: ${matchedItem.currentStock}, Requested: ${target.quantity}).`,
          };
        }
        updatedBalance = Math.max(0, matchedItem.currentStock - target.quantity);
        setInventory((prev) =>
          prev.map((i) =>
            i.id === matchedItem.id
              ? {
                  ...i,
                  currentStock: updatedBalance,
                  issuedStock: i.issuedStock + target.quantity,
                }
              : i
          )
        );
      }
    }

    setTransactions((prev) =>
      prev.map((tx) => {
        if (tx.id !== id) return tx;
        return {
          ...tx,
          status: approved ? 'Issued' : 'Rejected',
          eqManagerApprovalStatus: approved ? 'Approved by EQ Manager' : 'Rejected',
          eqManagerApprovedBy: currentUser.name,
          balanceAfter: updatedBalance,
          remarks: remarks
            ? `${tx.remarks ? `${tx.remarks} | ` : ''}EQ Manager (${currentUser.name}): ${remarks}`
            : `${tx.remarks ? `${tx.remarks} | ` : ''}${approved ? 'Approved' : 'Rejected'} by EQ Manager (${currentUser.name})`,
        };
      })
    );

    addAuditLog(
      'Inventory',
      approved ? 'EQ Manager Approved Ledger Issue' : 'EQ Manager Rejected Ledger Issue',
      target.materialCode,
      `${currentUser.name} ${approved ? 'approved' : 'rejected'} Store Ledger entry ${id} (${target.classification}, Qty ${target.quantity})`
    );

    return {
      success: true,
      message: approved
        ? `EQ Manager permission granted for ${target.materialCode}. Stock issued & balance updated.`
        : `EQ Manager rejected issuance for ${target.materialCode}.`,
    };
  };

  const updateStockTransaction = (id: string, updates: Partial<StockTransaction>) => {
    setTransactions((prev) =>
      prev.map((tx) => {
        if (tx.id !== id) return tx;
        const nextMovement =
          updates.movement ??
          tx.movement ??
          (updates.transactionType === 'Receipt'
            ? 'In'
            : updates.transactionType === 'Issue'
            ? 'Out'
            : tx.transactionType === 'Receipt'
            ? 'In'
            : 'Out');
        const nextType: StockTransaction['transactionType'] =
          nextMovement === 'In' ? 'Receipt' : nextMovement === 'Out' ? 'Issue' : 'Adjustment';
        return {
          ...tx,
          ...updates,
          movement: nextMovement,
          transactionType: nextType,
          recipientName: updates.applicant !== undefined ? updates.applicant : tx.recipientName,
        };
      })
    );
    addAuditLog('Inventory', 'Updated Store Ledger Entry', id, `Updated store ledger row ${id}`);
  };

  const deleteStockTransaction = (id: string) => {
    const target = transactions.find((t) => t.id === id);
    setTransactions((prev) => prev.filter((t) => t.id !== id));
    addAuditLog(
      'Inventory',
      'Deleted Store Ledger Entry',
      id,
      `Deleted store ledger row ${id} (${target?.materialCode || ''})`
    );
  };

  // Plant Master: Sheds & Lines
  const addPlantShed = (shedData: Omit<PlantShed, 'id'>) => {
    const newShed: PlantShed = {
      ...shedData,
      id: `shed-${Date.now().toString().slice(-4)}`,
    };
    setPlantSheds((prev) => [...prev, newShed]);
    addAuditLog('Plant Master', 'Added Production Shed', newShed.id, `Created ${newShed.name} with ${newShed.lines.length} lines`);
  };

  const updatePlantShed = (id: string, updates: Partial<PlantShed>) => {
    const existingShed = plantSheds.find((s) => s.id === id);
    const oldName = existingShed?.name;
    const newName = updates.name?.trim();

    setPlantSheds((prev) =>
      prev.map((s) => {
        if (s.id === id) {
          const updated = { ...s, ...updates, ...(newName ? { name: newName } : {}) };
          addAuditLog('Plant Master', 'Updated Production Shed', id, `Updated shed ${s.name}${newName && newName !== s.name ? ` → ${newName}` : ''} details`);
          return updated;
        }
        return s;
      })
    );

    // Cross-page cascade: when a shed name is renamed, propagate immediately to all modules
    if (oldName && newName && oldName !== newName) {
      setEquipments((prev) => prev.map((eq) => (eq.shed === oldName ? { ...eq, shed: newName } : eq)));
      setDowntimeRecords((prev) => prev.map((d) => (d.shed === oldName ? { ...d, shed: newName } : d)));
      setAttendanceRecords((prev) => prev.map((a) => (a.shed === oldName ? { ...a, shed: newName } : a)));
      setEmployees((prev) => prev.map((e) => (e.shed === oldName ? { ...e, shed: newName } : e)));
      setWorkorders((prev) => prev.map((w) => (w.shed === oldName ? { ...w, shed: newName } : w)));
      setRequests((prev) => prev.map((r) => (r.shed === oldName ? { ...r, shed: newName } : r)));
      setLeaveApplications((prev) => prev.map((l) => (l.shed === oldName ? { ...l, shed: newName } : l)));
      setSerialSheetData((prev) => prev.map((s) => (s.shed === oldName ? { ...s, shed: newName } : s)));
      setUsers((prev) => prev.map((u) => (u.assignedShed === oldName ? { ...u, assignedShed: newName } : u)));
      setCurrentUserState((prev) => (prev.assignedShed === oldName ? { ...prev, assignedShed: newName } : prev));
    }
  };

  const deletePlantShed = (id: string) => {
    setPlantSheds((prev) => prev.filter((s) => s.id !== id));
    addAuditLog('Plant Master', 'Deleted Production Shed', id, `Removed shed`);
  };

  const addLineToShed = (shedId: string, lineName: string) => {
    setPlantSheds((prev) =>
      prev.map((s) => {
        if (s.id === shedId) {
          if (s.lines.includes(lineName)) return s;
          const updatedLines = [...s.lines, lineName];
          addAuditLog('Plant Master', 'Added Line to Shed', shedId, `Added ${lineName} to ${s.name}`);
          return { ...s, lines: updatedLines };
        }
        return s;
      })
    );
  };

  const removeLineFromShed = (shedId: string, lineName: string) => {
    setPlantSheds((prev) =>
      prev.map((s) => {
        if (s.id === shedId) {
          const updatedLines = s.lines.filter((l) => l !== lineName);
          addAuditLog('Plant Master', 'Removed Line from Shed', shedId, `Removed ${lineName} from ${s.name}`);
          return { ...s, lines: updatedLines };
        }
        return s;
      })
    );
  };

  // Plant Master: Shed 1, 3 & 4 Equipment Master
  const addEquipment = (eqData: Omit<EquipmentMaster, 'id'>) => {
    const shedCode = eqData.shed.replace(/\s+/g, '').toUpperCase();
    const newEq: EquipmentMaster = {
      ...eqData,
      id: `EQ-${shedCode}-${Date.now().toString().slice(-4)}`,
    };
    setEquipments((prev) => [newEq, ...prev]);
    addAuditLog('Plant Master', 'Added Equipment', newEq.id, `Registered ${newEq.name} in ${newEq.shed} (${newEq.line})`);
  };

  const updateEquipment = (id: string, updates: Partial<EquipmentMaster>) => {
    setEquipments((prev) =>
      prev.map((eq) => (eq.id === id ? { ...eq, ...updates } : eq))
    );
    addAuditLog('Plant Master', 'Updated Equipment', id, `Updated parameters for equipment ${id}`);
  };

  const deleteEquipment = (id: string) => {
    setEquipments((prev) => prev.filter((eq) => eq.id !== id));
    addAuditLog('Plant Master', 'Deleted Equipment', id, `Removed equipment record ${id}`);
  };

  const updateEquipmentStatus = (id: string, status: EquipmentMaster['status'], notes?: string) => {
    setEquipments((prev) =>
      prev.map((eq) =>
        eq.id === id
          ? {
              ...eq,
              status,
              notes: notes !== undefined ? notes : eq.notes,
              lastMaintenanceDate:
                status === 'Operational' ? new Date().toISOString().split('T')[0] : eq.lastMaintenanceDate,
            }
          : eq
      )
    );
    addAuditLog('Plant Master', 'Equipment Status Transition', id, `Transitioned ${id} to ${status}`);
  };

  // PM Monitoring: Record completed/updated PM with date, status, checklist, parts replaced & work details
  const recordEquipmentPM = (
    equipmentId: string,
    logData: Omit<PMLogEntry, 'id' | 'recordedAt'>,
    machineStatusAfterPM?: EquipmentMaster['status']
  ) => {
    const entry: PMLogEntry = {
      ...logData,
      id: `PM-${Date.now().toString().slice(-6)}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
      recordedAt: new Date().toISOString(),
    };

    const derivedPmStatus: EquipmentMaster['pmStatus'] =
      logData.status === 'In Progress'
        ? 'In Progress'
        : logData.status === 'Pending Spares'
        ? 'Pending PM'
        : 'PM Completed';

    const targetEq = equipments.find((e) => e.id === equipmentId);

    setEquipments((prev) =>
      prev.map((eq) => {
        if (eq.id !== equipmentId) return eq;
        const nextHistory = [entry, ...(eq.pmHistory || [])];
        const nextMachineStatus =
          machineStatusAfterPM ||
          (logData.status === 'In Progress' || logData.status === 'Pending Spares'
            ? 'Under Maintenance'
            : 'Operational');
        return {
          ...eq,
          status: nextMachineStatus,
          pmFrequency: logData.pmType,
          lastMaintenanceDate: logData.pmDate,
          nextPmDate: logData.nextPmDueDate,
          nextCalibrationDate: logData.nextPmDueDate,
          pmStatus: derivedPmStatus,
          lastPmPartsChanged: logData.partsReplaced.trim() || 'None',
          lastPmSummary: logData.workDoneDetails.trim(),
          lastPmBy: logData.performedBy.trim() || currentUser.name,
          assignedEngineer: logData.performedBy.trim() || eq.assignedEngineer,
          healthScore:
            logData.status === 'Completed'
              ? 100
              : logData.status === 'Completed with Observations'
              ? Math.max(eq.healthScore, 92)
              : eq.healthScore,
          pmHistory: nextHistory,
        };
      })
    );

    addAuditLog(
      'Plant Master',
      `PM Logged · ${logData.status}`,
      equipmentId,
      `PM (${logData.pmType}) logged for ${targetEq?.name || equipmentId} on ${logData.pmDate} by ${logData.performedBy}. Parts changed: ${logData.partsReplaced || 'None'}. Next PM due: ${logData.nextPmDueDate}`
    );
  };

  const deleteEquipmentPMLog = (equipmentId: string, logId: string) => {
    setEquipments((prev) =>
      prev.map((eq) => {
        if (eq.id !== equipmentId) return eq;
        const remaining = (eq.pmHistory || []).filter((h) => h.id !== logId);
        const latest = remaining[0];
        return {
          ...eq,
          pmHistory: remaining,
          lastMaintenanceDate: latest ? latest.pmDate : eq.lastMaintenanceDate,
          nextPmDate: latest ? latest.nextPmDueDate : eq.nextPmDate,
          lastPmPartsChanged: latest ? latest.partsReplaced : undefined,
          lastPmSummary: latest ? latest.workDoneDetails : undefined,
          lastPmBy: latest ? latest.performedBy : undefined,
        };
      })
    );
    addAuditLog('Plant Master', 'Deleted PM Log Entry', logId, `Removed PM log ${logId} from machine ${equipmentId}`);
  };

  // Plant Master: Camera Models
  const addCameraModel = (modelData: Omit<CameraModelMaster, 'id'>) => {
    const newModel: CameraModelMaster = {
      ...modelData,
      id: `mod-${Date.now().toString().slice(-4)}`,
    };
    setCameraModels((prev) => [...prev, newModel]);
    addAuditLog('Plant Master', 'Added Camera Model', newModel.id, `Added model ${newModel.modelNumber} (${newModel.series})`);
  };

  const deleteCameraModel = (id: string) => {
    setCameraModels((prev) => prev.filter((m) => m.id !== id));
    addAuditLog('Plant Master', 'Deleted Camera Model', id, `Removed model master`);
  };

  const toggleCameraModelActive = (id: string) => {
    setCameraModels((prev) =>
      prev.map((m) => (m.id === id ? { ...m, active: !m.active } : m))
    );
  };

  const addProductionStage = (stageName: string) => {
    const trimmed = stageName.trim();
    if (!trimmed) return;
    setProductionStages((prev) => {
      if (prev.some((s) => s.toLowerCase() === trimmed.toLowerCase())) return prev;
      return [...prev, trimmed];
    });
    addAuditLog('Plant Master', 'Added Production Stage', trimmed, `Added production stage "${trimmed}"`);
  };

  const removeProductionStage = (stageName: string) => {
    setProductionStages((prev) => prev.filter((s) => s !== stageName));
    addAuditLog('Plant Master', 'Removed Production Stage', stageName, `Removed production stage "${stageName}"`);
  };

  // Serial Sheet: User uploads multiple Excel files -> search SN across all uploaded sheets
  const insertSerialSheet = (
    entries: SerialSheetEntry[],
    filename: string,
    sheetNames: string[] = ['Sheet1'],
    replaceAll = false
  ) => {
    const taggedEntries = entries.map((e) => ({
      ...e,
      sourceFileName: e.sourceFileName || filename,
    }));

    if (replaceAll) {
      setSerialSheetData(taggedEntries);
      setUploadedSerialSheets([
        {
          id: `sheet-${Date.now().toString().slice(-5)}`,
          filename,
          sheetNames,
          rowCount: taggedEntries.length,
          uploadedAt: new Date().toISOString(),
          uploadedBy: currentUser.name,
        },
      ]);
    } else {
      setSerialSheetData((prev) => {
        const merged = new Map<string, SerialSheetEntry>();
        prev.forEach((item) => {
          merged.set(item.serialNumber.trim().toUpperCase(), item);
        });
        taggedEntries.forEach((item) => {
          merged.set(item.serialNumber.trim().toUpperCase(), item);
        });
        return Array.from(merged.values());
      });
      setUploadedSerialSheets((prev) => [
        {
          id: `sheet-${Date.now().toString().slice(-5)}-${Math.floor(Math.random() * 100)}`,
          filename,
          sheetNames,
          rowCount: taggedEntries.length,
          uploadedAt: new Date().toISOString(),
          uploadedBy: currentUser.name,
        },
        ...prev,
      ]);
    }

    setActiveSerialSheetName(filename);
    addAuditLog(
      'Workorders',
      'Uploaded Serial Excel Sheet',
      filename,
      `Uploaded and indexed ${entries.length} serial numbers from ${filename} (${sheetNames.join(', ')})`
    );
  };

  const removeUploadedSerialSheet = (sheetId: string) => {
    const target = uploadedSerialSheets.find((s) => s.id === sheetId);
    if (!target) return;
    setUploadedSerialSheets((prev) => prev.filter((s) => s.id !== sheetId));
    setSerialSheetData((prev) => prev.filter((row) => row.sourceFileName !== target.filename));
    addAuditLog('Workorders', 'Removed Uploaded Excel Sheet', target.filename, `Removed indexed rows from ${target.filename}`);
  };

  const searchSerialNumberInSheet = (serialNumber: string): SerialSheetEntry | undefined => {
    const clean = serialNumber.trim().toUpperCase();
    if (!clean) return undefined;
    return (
      serialSheetData.find((s) => s.serialNumber.trim().toUpperCase() === clean) ||
      serialSheetData.find((s) => s.serialNumber.trim().toUpperCase().includes(clean))
    );
  };

  // Stock transactions import as per date or full Store Ledger template
  const importStockTransactions = (imported: StockTransaction[]) => {
    const enriched = imported.map((txn) => {
      const txDate = txn.transactionDate || txn.timestamp.slice(0, 10) || getLocalTodayDate();
      const movement: 'In' | 'Out' | 'Adjustment' =
        txn.movement ||
        (txn.transactionType === 'Receipt'
          ? 'In'
          : txn.transactionType === 'Issue'
          ? 'Out'
          : 'Adjustment');
      return {
        ...txn,
        transactionDate: txDate,
        month: txn.month || formatLedgerMonth(txDate),
        shift: txn.shift || 'Day Shift',
        movement,
        transactionType: (movement === 'In' ? 'Receipt' : movement === 'Out' ? 'Issue' : 'Adjustment') as StockTransaction['transactionType'],
      };
    });

    setTransactions((prev) => [...enriched, ...prev]);
    setInventory((prev) => {
      let currentInv = [...prev];
      enriched.forEach((txn) => {
        const item = currentInv.find(
          (i) => i.materialCode.trim().toLowerCase() === txn.materialCode.trim().toLowerCase()
        );
        if (item) {
          const isIn = txn.movement === 'In' || txn.transactionType === 'Receipt';
          const isOut = txn.movement === 'Out' || txn.transactionType === 'Issue';
          const delta = isIn ? txn.quantity : isOut ? -txn.quantity : 0;
          const newCurrent = Math.max(0, item.currentStock + delta);
          const newReceived = isIn ? item.receivedStock + txn.quantity : item.receivedStock;
          const newIssued = isOut ? item.issuedStock + txn.quantity : item.issuedStock;
          currentInv = currentInv.map((i) =>
            i.id === item.id
              ? { ...i, currentStock: newCurrent, receivedStock: newReceived, issuedStock: newIssued }
              : i
          );
        }
      });
      return currentInv;
    });

    // Auto-add any imported classifications to manual categories list
    const importedClasses = Array.from(
      new Set(enriched.map((t) => (t.classification || '').trim()).filter((c) => c && c !== '-'))
    );
    if (importedClasses.length > 0) {
      setInventoryCategories((prev) => {
        const next = [...prev];
        importedClasses.forEach((cat) => {
          if (!next.some((existing) => existing.toLowerCase() === cat.toLowerCase())) {
            next.push(cat);
          }
        });
        return next;
      });
    }

    addAuditLog('Inventory', 'Imported Store Ledger Data', `BATCH-${enriched.length}`, `Imported ${enriched.length} store ledger records`);
  };

  // Employee Member Roster & Drop Management
  const addEmployee = (empData: Omit<EmployeeMember, 'id'> & { id?: string }) => {
    const customId = empData.id?.trim();
    const resolvedId = customId || `EMP-${Date.now().toString().slice(-4)}`;
    const newEmp: EmployeeMember = {
      ...empData,
      id: resolvedId,
      batchCode: empData.batchCode?.trim()
        ? empData.batchCode.trim().toUpperCase()
        : getEmployeeBatchCode({ id: resolvedId }),
      permanentDay: false, // All staff shifts are editable (no fixed shift members)
      isDropped: false,
    };
    setEmployees((prev) => [...prev, newEmp]);
    addAuditLog('Attendance', 'Added Employee to Department', newEmp.id, `Added ${newEmp.name} (${newEmp.batchCode} · ${newEmp.employmentType}) to ${newEmp.shed}`);
  };

  const updateEmployee = (id: string, updates: Partial<EmployeeMember>) => {
    const cleanEmpId = id.trim().toLowerCase();
    const sanitizedUpdates: Partial<EmployeeMember> = {
      ...updates,
      ...(updates.batchCode !== undefined ? { batchCode: updates.batchCode.trim().toUpperCase() } : {}),
      permanentDay: false, // Always editable shift
    };

    setEmployees((prev) =>
      prev.map((e) => {
        if (e.id.trim().toLowerCase() === cleanEmpId) {
          const updated = { ...e, ...sanitizedUpdates };
          addAuditLog('Attendance', 'Updated Employee Record', id, `Updated information for ${updated.name}`);
          return updated;
        }
        return e;
      })
    );

    // Cross-sync shared fields into Attendance Records, Leave Applications, and Corrections
    const attPatch: Partial<AttendanceRecord> = {};
    if (sanitizedUpdates.name !== undefined) attPatch.employeeName = sanitizedUpdates.name;
    if (sanitizedUpdates.batchCode !== undefined) attPatch.batchCode = sanitizedUpdates.batchCode;
    if (sanitizedUpdates.desig !== undefined) attPatch.designation = sanitizedUpdates.desig;
    if (sanitizedUpdates.shed !== undefined) attPatch.shed = sanitizedUpdates.shed;
    if (sanitizedUpdates.area !== undefined) attPatch.area = sanitizedUpdates.area;
    if (sanitizedUpdates.line !== undefined) attPatch.line = sanitizedUpdates.line;
    if (sanitizedUpdates.employmentType !== undefined) attPatch.employmentType = sanitizedUpdates.employmentType;
    if (sanitizedUpdates.skillLevel !== undefined) attPatch.skillLevel = sanitizedUpdates.skillLevel;
    if (sanitizedUpdates.isDropped !== undefined) attPatch.isDropped = sanitizedUpdates.isDropped;

    if (Object.keys(attPatch).length > 0) {
      setAttendanceRecords((prev) =>
        prev.map((rec) =>
          rec.employeeId.trim().toLowerCase() === cleanEmpId ? { ...rec, ...attPatch } : rec
        )
      );
    }

    if (updates.name !== undefined || updates.shed !== undefined || updates.line !== undefined) {
      setLeaveApplications((prev) =>
        prev.map((l) =>
          l.employeeId.trim().toLowerCase() === cleanEmpId
            ? {
                ...l,
                ...(updates.name !== undefined ? { employeeName: updates.name } : {}),
                ...(updates.shed !== undefined ? { shed: updates.shed } : {}),
                ...(updates.line !== undefined ? { line: updates.line } : {}),
              }
            : l
        )
      );
      setCorrectionRequests((prev) =>
        prev.map((c) =>
          c.employeeId.trim().toLowerCase() === cleanEmpId && updates.name !== undefined
            ? { ...c, employeeName: updates.name }
            : c
        )
      );
    }

    // Cross-sync shared profile fields back to matching UserAccount(s)
    const userSyncPatch: Partial<UserAccount> = {};
    if (updates.name !== undefined) userSyncPatch.name = updates.name;
    if (updates.shed !== undefined) userSyncPatch.assignedShed = updates.shed;
    if (updates.line !== undefined) userSyncPatch.assignedLine = updates.line;
    if (updates.area !== undefined) userSyncPatch.assignedArea = updates.area;
    if (updates.email !== undefined) userSyncPatch.email = updates.email;
    if (updates.phone !== undefined) userSyncPatch.phone = updates.phone;
    if (updates.address !== undefined) userSyncPatch.address = updates.address;
    if (updates.qualification !== undefined) userSyncPatch.qualification = updates.qualification;
    if (updates.photoUrl !== undefined) userSyncPatch.photoUrl = updates.photoUrl;

    if (Object.keys(userSyncPatch).length > 0) {
      setUsers((prev) =>
        prev.map((u) => (u.employeeId.trim().toLowerCase() === cleanEmpId ? { ...u, ...userSyncPatch } : u))
      );
      setCurrentUserState((prev) =>
        prev.employeeId.trim().toLowerCase() === cleanEmpId ? { ...prev, ...userSyncPatch } : prev
      );
    }
  };

  const deleteEmployee = (id: string) => {
    const cleanEmpId = id.trim().toLowerCase();
    const emp = employees.find((e) => e.id.trim().toLowerCase() === cleanEmpId);
    setEmployees((prev) => prev.filter((e) => e.id.trim().toLowerCase() !== cleanEmpId));
    // Propagate deletion across Attendance Roster, Power BI, Leaves, Corrections, and non-admin UserAccounts
    setAttendanceRecords((prev) => prev.filter((r) => r.employeeId.trim().toLowerCase() !== cleanEmpId));
    setCorrectionRequests((prev) => prev.filter((c) => c.employeeId.trim().toLowerCase() !== cleanEmpId));
    setLeaveApplications((prev) => prev.filter((l) => l.employeeId.trim().toLowerCase() !== cleanEmpId));
    setUsers((prev) =>
      prev.filter(
        (u) =>
          u.employeeId.trim().toLowerCase() !== cleanEmpId ||
          u.role === 'Super Admin' ||
          u.id === currentUser.id
      )
    );
    addAuditLog(
      'Attendance',
      'Deleted Employee',
      id,
      `Removed ${emp ? emp.name : id} from Staff Profiles, Attendance Roster, Leaves & Corrections`
    );
  };

  const dropEmployee = (id: string, reason: string) => {
    const cleanEmpId = id.trim().toLowerCase();
    const dropDate = getLocalTodayDate();
    setEmployees((prev) =>
      prev.map((e) =>
        e.id.trim().toLowerCase() === cleanEmpId
          ? {
              ...e,
              isDropped: true,
              dropReason: reason,
              droppedDate: dropDate,
            }
          : e
      )
    );
    setAttendanceRecords((prev) =>
      prev.map((rec) =>
        rec.employeeId.trim().toLowerCase() === cleanEmpId ? { ...rec, isDropped: true } : rec
      )
    );
    addAuditLog('Attendance', 'Marked Employee Dropped / Relieved', id, `Reason: ${reason}`);
  };

  const toggleEmployeeShift = (id: string) => {
    setEmployees((prev) =>
      prev.map((e) => {
        if (e.id === id) {
          const nextShift: ShiftType = e.currentShift === 'Day Shift' ? 'Night Shift' : 'Day Shift';
          addAuditLog('Attendance', 'Toggled Employee Shift', id, `Rotated ${e.name} to ${nextShift}`);
          return { ...e, currentShift: nextShift, permanentDay: false };
        }
        return e;
      })
    );
  };

  const addMesStation = (
    station: Omit<MESStationGuide, 'id' | 'updatedAt' | 'updatedBy'>
  ): MESStationGuide => {
    const newStation: MESStationGuide = {
      ...station,
      id: `stn-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 100)}`,
      updatedBy: currentUser.name,
      updatedAt: getLocalTodayDate(),
    };
    setMesStations((prev) => [...prev, newStation]);
    addAuditLog(
      'MES Support',
      'Added Station Process Guide',
      newStation.id,
      `Created station guide "${newStation.name}" (${newStation.category}) with ${newStation.setupProcedure.length} setup steps and ${newStation.mediaItems.length} media items.`
    );
    return newStation;
  };

  const updateMesStation = (id: string, updates: Partial<MESStationGuide>) => {
    setMesStations((prev) =>
      prev.map((st) =>
        st.id === id
          ? {
              ...st,
              ...updates,
              updatedBy: currentUser.name,
              updatedAt: getLocalTodayDate(),
            }
          : st
      )
    );
    addAuditLog(
      'MES Support',
      'Updated Station Process Guide',
      id,
      `Updated station guide "${updates.name || id}"`
    );
  };

  const deleteMesStation = (id: string) => {
    const target = mesStations.find((s) => s.id === id);
    setMesStations((prev) => prev.filter((s) => s.id !== id));
    addAuditLog(
      'MES Support',
      'Deleted Station Process Guide',
      id,
      `Removed station guide "${target?.name || id}"`
    );
  };

  const updateSystemConfig = (updates: Partial<SystemConfig>) => {
    setSystemConfig((prev) => {
      const next = { ...prev, ...updates };
      addAuditLog('System Config', 'Updated Website & System Config', 'GLOBAL_CONFIG', `Updated site configuration settings`);
      return next;
    });
  };

  const resetToDefaultData = () => {
    setSystemConfig(INITIAL_SYSTEM_CONFIG);
    setUsers(INITIAL_USERS);
    setCurrentUser(INITIAL_USERS[0]);
    setRequests(INITIAL_REQUESTS);
    setDowntimeRecords(INITIAL_DOWNTIME_RECORDS);
    setAttendanceRecords(INITIAL_ATTENDANCE_RECORDS);
    setEmployees(INITIAL_EMPLOYEES);
    setLeaveApplications(INITIAL_LEAVE_APPLICATIONS);
    setCorrectionRequests([]);
    setRcaCases(INITIAL_RCA_CASES);
    setWorkorders(INITIAL_WORKORDERS);
    setInventory(INITIAL_INVENTORY);
    setInventoryCategories([...DEFAULT_INVENTORY_CATEGORIES]);
    setCategoryApprovalPolicies({});
    setTransactions(INITIAL_TRANSACTIONS);
    setAuditLogs(INITIAL_AUDIT_LOGS);
    setPlantSheds(INITIAL_PLANT_SHEDS);
    setEquipments(INITIAL_EQUIPMENT_LIST);
    setCameraModels(INITIAL_CAMERA_MODELS);
    setProductionStages(DEFAULT_PRODUCTION_STAGES);
    setMesStations(INITIAL_MES_STATIONS);
    setSerialSheetData(INITIAL_SERIAL_SHEET_DATA);
    setActiveSerialSheetName('CP_PLUS_Serial_Master.xlsx');
    localStorage.clear();
  };

  const exportDatabaseJson = (): string => {
    const db = {
      version: '2.0',
      exportedAt: new Date().toISOString(),
      exportedBy: currentUser.name,
      systemConfig,
      users,
      employees,
      requests,
      downtimeRecords,
      attendanceRecords,
      leaveApplications,
      correctionRequests,
      rcaCases,
      workorders,
      inventory,
      inventoryCategories,
      categoryApprovalPolicies,
      transactions,
      auditLogs,
      plantSheds,
      equipments,
      cameraModels,
      productionStages,
      mesStations,
      serialSheetData,
    };
    return JSON.stringify(db, null, 2);
  };

  const restoreDatabaseJson = (jsonString: string): boolean => {
    try {
      const parsed = JSON.parse(jsonString);
      if (parsed.systemConfig) setSystemConfig(parsed.systemConfig);
      if (parsed.users) setUsers(parsed.users);
      if (parsed.employees) setEmployees(parsed.employees);
      if (parsed.requests) setRequests(parsed.requests);
      if (parsed.downtimeRecords) setDowntimeRecords(parsed.downtimeRecords);
      if (parsed.attendanceRecords) setAttendanceRecords(parsed.attendanceRecords);
      if (parsed.leaveApplications) setLeaveApplications(parsed.leaveApplications);
      if (parsed.rcaCases) setRcaCases(parsed.rcaCases);
      if (parsed.workorders) setWorkorders(parsed.workorders);
      if (parsed.inventory) setInventory(parsed.inventory);
      if (parsed.inventoryCategories) setInventoryCategories(parsed.inventoryCategories);
      if (parsed.categoryApprovalPolicies) {
        setCategoryApprovalPolicies(parsed.categoryApprovalPolicies);
      }
      if (parsed.transactions) setTransactions(parsed.transactions);
      if (parsed.auditLogs) setAuditLogs(parsed.auditLogs);
      if (parsed.plantSheds) setPlantSheds(parsed.plantSheds);
      if (parsed.equipments) setEquipments(parsed.equipments);
      if (parsed.cameraModels) setCameraModels(parsed.cameraModels);
      if (parsed.productionStages) setProductionStages(parsed.productionStages);
      if (parsed.mesStations) setMesStations(parsed.mesStations);
      if (parsed.serialSheetData) setSerialSheetData(parsed.serialSheetData);
      addAuditLog('System Config', 'Restored Full Database', 'DATABASE_RESTORE', 'Super Admin restored database from backup file.');
      return true;
    } catch {
      return false;
    }
  };

  return (
    <AppContext.Provider
      value={{
        currentUser,
        isAuthenticated,
        setCurrentUser,
        authenticateWithEmployeeId,
        logout,
        users,
        addUser,
        updateUser,
        deleteUser,
        toggleUserActive,
        delegateUserPermission,
        setUserPermission,
        setUserModuleAccess,
        applyUserAccessPreset,
        bulkUpdateUserAccess,
        hasPermission,
        canAccessModule,
        requests,
        createRequest,
        processNormalRequestStore,
        processCriticalRequestStore,
        approveRequestIncharge,
        approveRequestManager,
        issueRequestedMaterial,
        downtimeRecords,
        addDowntimeRecord,
        addDowntimeRecordsBatch,
        updateDowntimeRecord,
        deleteDowntimeRecord,
        importDowntimeRecords,
        attendanceRecords,
        markAttendance,
        markAttendanceByQR,
        updateAttendanceRecord,
        updateAttendanceInOut,
        upsertManualAttendance,
        deleteAttendanceRecord,
        finalizeDailyAttendanceBatch,
        isAttendanceLocked,
        correctionRequests,
        requestAttendanceCorrection,
        verifyAttendanceCorrection,
        rotateEmployeeShift,
        leaveApplications,
        applyLeave,
        approveLeaveIncharge,
        approveLeaveManager,
        rcaCases,
        addRCACase,
        updateRCACase,
        workorders,
        addWorkorder,
        updateWorkorder,
        addWorkorderSuggestion,
        lookupWorkorder,
        importWorkorders,
        inventory,
        inventoryCategories,
        categoryApprovalPolicies,
        getCategoryApprovalPolicy,
        setCategoryApprovalPolicy,
        addInventoryCategory,
        removeInventoryCategory,
        transactions,
        addInventoryItem,
        updateInventoryItem,
        deleteInventoryItem,
        deleteInventoryItems,
        importInventoryMasterExcel,
        adjustInventoryStock,
        addStockTransaction,
        updateStockTransaction,
        deleteStockTransaction,
        approveLedgerEntryByEqManager,
        importStockTransactions,
        plantSheds,
        addPlantShed,
        updatePlantShed,
        deletePlantShed,
        addLineToShed,
        removeLineFromShed,
        equipments,
        addEquipment,
        updateEquipment,
        deleteEquipment,
        updateEquipmentStatus,
        recordEquipmentPM,
        deleteEquipmentPMLog,
        cameraModels,
        addCameraModel,
        deleteCameraModel,
        toggleCameraModelActive,
        productionStages,
        addProductionStage,
        removeProductionStage,
        mesStations,
        addMesStation,
        updateMesStation,
        deleteMesStation,
        employees,
        addEmployee,
        updateEmployee,
        deleteEmployee,
        dropEmployee,
        toggleEmployeeShift,
        serialSheetData,
        activeSerialSheetName,
        uploadedSerialSheets,
        insertSerialSheet,
        removeUploadedSerialSheet,
        searchSerialNumberInSheet,
        theme,
        setTheme,
        toggleTheme,
        systemConfig,
        updateSystemConfig,
        auditLogs,
        addAuditLog,
        resetToDefaultData,
        exportDatabaseJson,
        restoreDatabaseJson,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
