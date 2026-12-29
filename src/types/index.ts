export type UserRole =
  | 'Super Admin'
  | 'Engineer'
  | 'Equipment Incharge'
  | 'Area Incharge'
  | 'Line Leader'
  | 'Line Engineer'
  | 'Store Keeper';

export interface UserAccount {
  id: string;
  username: string;
  name: string;
  email: string;
  role: UserRole;
  employeeId: string;
  department: string;
  assignedArea?: string;
  assignedLine?: string;
  assignedShed?: string;
  isActive: boolean;
  createdAt: string;
  lastLogin?: string;
  password?: string;
  phone?: string;
  address?: string;
  qualification?: string;
  photoUrl?: string;
  customPermissions?: string[]; // Explicitly granted action permissions (overrides role default)
  revokedPermissions?: string[]; // Explicitly revoked/denied action permissions (overrides role default)
  allowedModules?: string[]; // Explicitly allowed sidebar modules (overrides role default)
  deniedModules?: string[]; // Explicitly blocked/denied sidebar modules (overrides role default)
}

export type RequestPriority = 'Normal' | 'Critical';

export type MaterialRequestType = 'New' | 'Replacement';

export type RequestStatus =
  | 'Pending Store Review'
  | 'Pending Equipment Incharge Approval'
  | 'Pending Manager Approval'
  | 'Approved'
  | 'Rejected'
  | 'Issued'
  | 'Completed';

export interface ApprovalActionLog {
  id: string;
  userId: string;
  userName: string;
  userRole: UserRole;
  action: 'Submitted' | 'Reviewed' | 'Approved' | 'Rejected' | 'Issued' | 'Completed';
  timestamp: string;
  remarks: string;
}

export type CategoryApprovalPolicy = 'mandatory' | 'optional' | 'none';

export interface RequestItem {
  id: string;
  materialCode: string;
  materialName: string;
  category?: string;
  requestedQty: number;
  issuedQty?: number;
  unit: string;
}

export interface MaterialRequest {
  id: string; // e.g. REQ-2026-001
  createdAt: string;
  requesterId: string;
  requesterEmployeeId?: string;
  requesterName: string;
  requesterRole: UserRole;
  department: string;
  productionArea: string;
  productionLine: string;
  shed: string;
  // Multiple materials support (max 10)
  items: RequestItem[];
  // Legacy single item fields for backward compatibility
  materialCode?: string;
  materialName?: string;
  requestedQty?: number;
  issuedQty?: number;
  priority: RequestPriority;
  newOrReplacement?: MaterialRequestType; // 'New' | 'Replacement' selected in request form
  approvalPolicy?: CategoryApprovalPolicy; // Effective category EQ Manager permission policy
  eqManagerPermissionRequested?: boolean; // Optional toggle for Consumables replacements
  issuedByUserId?: string; // Auto-decided from Login ID of user who issued/gave the material
  issuedByEmployeeId?: string;
  issuedByName?: string;
  issuedByRole?: UserRole;
  issuedAt?: string;
  reason: string;
  description: string;
  attachmentName?: string;
  status: RequestStatus;
  history: ApprovalActionLog[];
}

export type ShiftType = 'Day Shift' | 'Night Shift' | 'General Shift';

export type AttendanceStatus =
  | 'Present'
  | 'Absent'
  | 'Leave'
  | 'Emergency Leave'
  | 'Suspended'
  | 'On Duty'
  | 'Half Day';

export type AttendanceCategory = 'OT' | 'General';

export type AttendanceScanSlot = 'Morning OT' | 'Day General' | 'Night OT' | 'Night General';

export type EmploymentType = 'On-roll' | 'Off-roll';
export type SkillLevel = 'Unskilled' | 'Semi-skilled' | 'Skilled' | 'Highly Skilled';

export interface EmployeeMember {
  id: string; // e.g. EMP-102
  batchCode?: string; // Unique QR Batch Code printed on employee ID / badge (e.g. BCH-102)
  name: string;
  desig: string;
  shed: string;
  area: string;
  line: string;
  currentShift: ShiftType;
  permanentDay: boolean; // Retained as optional legacy flag (always false: all staff shifts editable)
  employmentType: EmploymentType;
  skillLevel: SkillLevel;
  contractorAgency?: string;
  joiningDate: string;
  phone?: string;
  email?: string;
  address?: string;
  qualification?: string;
  basicPay?: string;
  performance?: string;
  photoUrl?: string; // Uploaded employee profile photo (base64 data URL)
  isDropped?: boolean;
  dropReason?: string;
  droppedDate?: string;
}

export interface AttendanceRecord {
  id: string;
  employeeId: string;
  batchCode?: string; // Scanned QR Batch Code
  employeeName: string;
  date: string; // YYYY-MM-DD
  shift: ShiftType; // 'Day Shift' | 'Night Shift' | 'General Shift'
  attendanceCategory?: AttendanceCategory; // 'OT' | 'General'
  scanSlot?: AttendanceScanSlot; // 'Morning OT' | 'Day General' | 'Night OT' | 'Night General'
  scanTime?: string; // Local time HH:MM (24h) when QR was scanned
  inTime?: string; // 24h HH:MM punch-in time (outside 09:00-17:45 / 21:00-05:45 counts as OT)
  outTime?: string; // 24h HH:MM punch-out time
  regularMinutes?: number; // Minutes worked inside actual shift timing
  otMinutes?: number; // Total OT minutes outside actual shift timing
  otHours?: number; // Total OT hours (otMinutes / 60)
  scanMethod?: 'QR Scan' | 'Manual';
  area: string;
  line: string;
  shed: string; // Shed 1, Shed 3, Shed 4
  designation: string;
  status: AttendanceStatus;
  employmentType?: EmploymentType;
  skillLevel?: SkillLevel;
  markedByUserId: string;
  markedByUserName: string;
  timestamp: string; // ISO string used to evaluate 1-hour lock
  remarks?: string; // Optional reason (e.g., Leave request ID, Emergency Leave info, Suspension reason)
  isDropped?: boolean;
  correctionHistory?: {
    correctedBy: string;
    previousStatus: AttendanceStatus;
    newStatus: AttendanceStatus;
    reason: string;
    verifiedByEngineer: string;
    timestamp: string;
  }[];
}

export type LeaveType =
  | 'Casual Leave'
  | 'Sick Leave'
  | 'Privilege Leave'
  | 'Emergency Leave'
  | 'Earned Leave'
  | 'Compensatory Off';

export interface LeaveApplication {
  id: string;
  employeeId: string;
  employeeName: string;
  designation: string;
  line: string;
  shed: string;
  startDate: string;
  endDate: string;
  totalDays?: number;
  leaveType: LeaveType;
  reason: string;
  appliedAt: string;
  status: 'Pending Incharge Approval' | 'Pending Manager Approval' | 'Approved' | 'Rejected';
  inchargeApprovalRemarks?: string;
  managerApprovalRemarks?: string;
  reviewedByIncharge?: string;
  reviewedByManager?: string;
}

export interface AttendanceCorrectionRequest {
  id: string;
  attendanceId: string;
  employeeId: string;
  employeeName: string;
  date: string;
  shift: ShiftType;
  currentStatus: AttendanceStatus;
  requestedStatus: AttendanceStatus;
  reason: string;
  requestedBy: string;
  requestedAt: string;
  verifiedByEngineer?: string;
  status: 'Pending Verification' | 'Approved' | 'Rejected';
  decisionRemarks?: string;
}

export interface DowntimeRecord {
  id: string; // e.g. DT-2026-0142
  date: string; // YYYY-MM-DD
  shift: ShiftType;
  shed: string; // Shed 1, Shed 2, Shed 3, Shed 4
  line: string; // Line 1 - Line 9
  model: string; // CP Plus Model
  module?: string; // Camera Module / Sub-Assembly
  stages?: string; // Production Stage (selected or typed manually)
  station: string; // Station (selected or typed manually)
  description: string;
  startTime: string; // HH:MM
  endTime?: string | null; // HH:MM or null/blank if ongoing issue
  downtimeMinutes: number;
  productionLossUnits: number;
  manpowerLossHours?: number; // Optional: removed from active UI per industrial request
  rcaCategory?: string;
  rcaDetails?: string | null; // Free-text RCA, initially blank/null for Line Leader complaints
  immediateCorrection: string;
  preventiveAction: string;
  employeeName: string;
  pd_ll: string; // Production Line Leader name
  engineerName: string; // Line Engineer who solved/completed it
  status: 'Open' | 'Under Investigation' | 'Resolved' | 'Closed';
  // Manual Signed Paper Downtime Sheet attribution (Data Entry Person / EQ Shift Incharge)
  entryMode?: 'Live Complaint' | 'Manual Paper Sheet';
  paperSheetRef?: string; // Physical downtime slip / sheet reference number
  enteredByRole?: string; // e.g. 'Data Entry Person' | 'EQ Shift Incharge'
  enteredByName?: string; // Person who transcribed the signed paper sheet
  productionSignedBy?: string; // Production representative who signed on paper
  eqSignedBy?: string; // EQ Shift Incharge / Engineer who signed on paper
  paperSignedConfirmed?: boolean; // Confirms physical signature verified on paper sheet
}

export interface RCACase {
  id: string;
  linkedIssueOrDowntimeId?: string;
  title: string;
  model: string;
  line: string;
  station: string;
  dateIdentified: string;
  failureCategory: 'Board Component Damage' | 'Improper Soldering' | 'Programming Corrupt' | 'PoE/LAN Communication Drop' | 'Fixture Misalignment' | 'Sensor Drift';
  symptoms: string[];
  possibleCauses: string[];
  fiveWhys: {
    why1: string;
    why2: string;
    why3: string;
    why4: string;
    why5: string;
  };
  fishboneAnalysis: {
    man: string[];
    machine: string[];
    method: string[];
    material: string[];
    measurement: string[];
    environment: string[];
  };
  confirmedRootCause: string;
  correctiveAction: string;
  preventiveAction: string;
  responsiblePerson: string;
  targetClosureDate: string;
  verificationDate?: string;
  verificationStatus: 'Pending Verification' | 'Verified Effective' | 'Failed & Reopened';
  recurrenceMonitoring: {
    daysMonitored: number;
    recurrenceCount: number;
    status: 'Zero Recurrence' | 'Reoccurred';
  };
}

export interface Workorder {
  id: string; // WO-2026-8801
  workorderNumber: string;
  entryDateTime: string;
  engineerId: string;
  engineerName: string;
  modelNumber: string;
  line: string;
  shed: string;
  station: string;
  equipmentAssigned: string;
  isLatest: boolean;
  status: 'Scheduled' | 'In Progress' | 'On Hold' | 'Completed' | 'Cancelled';
  engineerNotes: string;
  // Serial numbers linked to this workorder for instant barcode scanning lookup
  serialNumbers: string[];
  suggestions: {
    id: string;
    authorName: string;
    authorRole: string;
    comment: string;
    timestamp: string;
  }[];
  auditHistory: {
    modifiedBy: string;
    timestamp: string;
    details: string;
  }[];
}

export interface PlantShed {
  id: string;
  name: string; // e.g. "Shed 1", "Shed 3", "Shed 4"
  description?: string;
  lines: string[]; // e.g. ["Line 1", "Line 2", "Line 3"]
}

export type EquipmentCategory =
  | 'SMT & Stencil'
  | 'Soldering & Reflow'
  | 'Testing & Inspection'
  | 'Assembly & Merging'
  | 'Optical & Lux'
  | 'Packaging & Boxing'
  | 'Camera Module';

export type EquipmentStatus =
  | 'Operational'
  | 'Under Maintenance'
  | 'Calibration Due'
  | 'Standby'
  | 'Decommissioned';

export type PMFrequency =
  | 'Daily'
  | 'Weekly'
  | 'Bi-Weekly'
  | 'Monthly'
  | 'Quarterly'
  | 'Half-Yearly'
  | 'Yearly';

export type PMStatus =
  | 'PM Completed'
  | 'PM Due Soon'
  | 'PM Overdue'
  | 'In Progress'
  | 'Pending PM';

export interface PMLogEntry {
  id: string;
  pmDate: string; // YYYY-MM-DD when PM was done
  nextPmDueDate: string; // YYYY-MM-DD next scheduled PM due date
  pmType: PMFrequency;
  status: 'Completed' | 'Completed with Observations' | 'In Progress' | 'Pending Spares';
  performedBy: string;
  verifiedBy?: string;
  shift?: 'Day Shift' | 'Night Shift';
  durationMinutes?: number;
  checklistSummary?: string[];
  partsReplaced: string; // Spares / consumables changed during PM
  workDoneDetails: string; // Detailed summary of everything serviced/changed
  remarks?: string;
  recordedAt: string; // ISO timestamp
}

export interface EquipmentMaster {
  id: string; // e.g. "EQ-SH1-01"
  name: string; // e.g. "Yamaha YSM20R Pick & Place SMT"
  shed: 'Shed 1' | 'Shed 3' | 'Shed 4' | string;
  line: string; // e.g. "Line 1"
  category: EquipmentCategory;
  modelNumber: string;
  manufacturer: string;
  serialNumber: string;
  status: EquipmentStatus;
  assignedEngineer: string;
  lastMaintenanceDate: string;
  nextCalibrationDate: string;
  operatingHours: number;
  healthScore: number; // 0 - 100
  notes?: string;
  // PM Monitoring fields
  pmFrequency?: PMFrequency;
  nextPmDate?: string; // YYYY-MM-DD
  pmStatus?: PMStatus;
  lastPmPartsChanged?: string;
  lastPmSummary?: string;
  lastPmBy?: string;
  pmHistory?: PMLogEntry[];
}

export interface CameraModelMaster {
  id: string;
  modelNumber: string; // e.g. "Nexivue IPC-402"
  series: string; // e.g. "Nexivue Series"
  description: string;
  defaultLine?: string;
  category: 'IP Camera' | 'HD Analog' | 'NVR' | 'PTZ' | 'Camera Module' | 'Accessories';
  active: boolean;
}

export interface SerialSheetEntry {
  serialNumber: string;
  workorderNumber: string;
  modelNumber: string;
  shed: string;
  line: string;
  station: string;
  status: string;
  batchDate: string;
  engineerName: string;
  notes?: string;
  sourceFileName?: string;
  sheetName?: string;
}

export interface UploadedExcelSheet {
  id: string;
  filename: string;
  sheetNames: string[];
  rowCount: number;
  uploadedAt: string;
  uploadedBy: string;
}

export interface InventoryItem {
  id: string;
  materialCode: string; // e.g. CP-MAT-0491
  sapCode?: string; // SAP / ERP Material Code
  materialName: string;
  specification?: string; // Technical specification / model / rating
  category: string;
  unit: string; // e.g. 'PCS' | 'SET' | 'ROLL' | 'MTR' | 'BOX'
  openingStock: number;
  receivedStock: number;
  issuedStock: number;
  currentStock: number;
  minimumStock: number;
  unitCost?: number; // Unit Cost in INR (₹)
  rackLocation: string;
  imageUrl?: string; // Optional material photo (compressed data URL)
}

export interface StockMasterExcelRow {
  materialCode: string;
  sapCode?: string;
  materialName: string;
  specification?: string;
  category?: string;
  unit?: string;
  unitCost?: number;
  qty: number; // Opening stock for new items, or stock to ADD when item already exists
  minimumStock?: number;
  rackLocation?: string;
  matchedInventoryId?: string; // Optional explicit/AI-matched existing InventoryItem.id
}

export interface StockTransaction {
  id: string;
  materialCode: string;
  materialName: string;
  specification?: string;
  classification?: string;
  transactionType: 'Receipt' | 'Issue' | 'Adjustment';
  movement?: 'In' | 'Out' | 'Adjustment'; // Store Ledger Movement (In/Out)
  quantity: number;
  unit?: string;
  balanceAfter: number; // Current Stock after movement
  newOrReplacement?: string; // 'New' | 'Replacement' | 'Consumable' | 'N/A'
  status?: string; // 'Completed' | 'Issued' | 'Received' | 'Pending' | 'Pending EQ Manager' | 'Returned'
  eqManagerApprovalStatus?: 'Not Required' | 'Pending EQ Manager' | 'Approved by EQ Manager' | 'Rejected';
  eqManagerApprovedBy?: string;
  area?: string; // Shed / Line / Shop-floor Area
  department?: string; // Equipment | Production | Quality | Process | IE | TRC
  applicant?: string; // Requester / Applicant name
  month?: string; // e.g. 'Nov-2026'
  shift?: string; // 'Day Shift' | 'Night Shift' | 'General Shift'
  referenceRequestId?: string;
  recipientName?: string;
  recipientEmployeeId?: string;
  storeKeeperName: string;
  givenBy?: string; // Auto-decided from Login ID of user who gave/issued the material (Name + Employee ID)
  givenByEmployeeId?: string;
  givenByRole?: UserRole;
  timestamp: string;
  transactionDate?: string; // YYYY-MM-DD
  remarks: string;
}

export interface AuditLogEntry {
  id: string;
  userId: string;
  userName: string;
  userRole: UserRole;
  module: 'Auth' | 'Requests' | 'Attendance' | 'Downtime' | 'RCA' | 'Workorders' | 'Inventory' | 'User Management' | 'System Config' | 'Leaves' | 'Plant Master' | 'MES Support';
  action: string;
  entityId: string;
  previousValue?: string;
  newValue?: string;
  timestamp: string;
  details: string;
}

export interface SystemConfig {
  siteTitle: string;
  facilityName: string;
  departmentName: string;
  supportEmail: string;
  criticalRequestManagerApprovalRequired: boolean;
  maintenanceMode: boolean;
  downtimeTargetMaxDailyMinutes: number;
  attendanceTargetPercentage: number;
  headerNotice: string;
  footerText: string;
  navLabels?: Record<string, string>; // Super Admin editable sidebar and header names
}

export interface MESStationMedia {
  id: string;
  type: 'image' | 'video';
  title: string;
  caption?: string;
  url?: string; // External URL, local public/asset path, or inline data URL fallback
  storageKey?: string; // IndexedDB blob key for uploaded local images/videos
  mimeType?: string;
  addedAt: string;
}

export interface MESFailureMode {
  issue: string;
  cause: string;
  fix: string;
}

export interface MESStationGuide {
  id: string;
  name: string;
  stageCode?: string; // e.g. "Stage 1 · SMT" or "Station 03"
  shed?: string; // e.g. "Shed 1", "Shed 3", "Shed 4", "All Sheds"
  category: string;
  workOverview: string; // What work is performed at this station / stage
  setupProcedure: string[]; // Step-by-step how to setup the station
  keyChecks: string[]; // Mandatory quality & process inspection points
  equipmentRequired: string[]; // Standard tooling, jigs & testing equipment
  commonFailures: MESFailureMode[]; // Failure modes & CAPA
  troubleshootingGuide: string[]; // Troubleshooting SOP
  specStandards: string; // Spec standards & tolerances
  safetyNotes?: string; // ESD / PPE / interlock safety instructions
  mediaItems: MESStationMedia[]; // Setup images & instructional videos
  updatedBy?: string;
  updatedAt?: string;
}

