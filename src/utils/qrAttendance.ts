import {
  AttendanceCategory,
  AttendanceRecord,
  AttendanceScanSlot,
  EmployeeMember,
  ShiftType,
} from '../types';

export const PLANT_DEPARTMENTS = [
  'Equipment',
  'Production',
  'Quality',
  'Process',
  'IE',
  'TRC',
] as const;

export type PlantDepartment = (typeof PLANT_DEPARTMENTS)[number];

/**
 * Attendance profiles are strictly limited to the Equipment department.
 * Production, Quality, Process, IE, and TRC users get user accounts only.
 */
export const isEquipmentDepartment = (dept?: string): boolean => {
  if (!dept) return false;
  const clean = dept.trim().toLowerCase();
  return clean === 'equipment' || clean.startsWith('equipment ');
};

export const normalizePlantDepartment = (dept?: string): PlantDepartment => {
  if (!dept) return 'Equipment';
  const clean = dept.trim().toLowerCase();
  if (clean === 'equipment' || clean.startsWith('equipment ') || clean.includes('equipment')) return 'Equipment';
  if (clean.includes('production') || clean.includes('final assembly') || clean.includes('(fa)')) return 'Production';
  if (clean.includes('quality') || clean === 'qa' || clean === 'qc') return 'Quality';
  if (clean.includes('process')) return 'Process';
  if (clean === 'ie' || clean.includes('industrial engineering')) return 'IE';
  if (clean === 'trc' || clean.includes('repair')) return 'TRC';
  return 'Production';
};

export interface QRScanWindowSpec {
  slot: AttendanceScanSlot;
  label: string;
  shift: ShiftType;
  category: AttendanceCategory;
  startMinutes: number; // inclusive
  endMinutes: number; // inclusive
  startDisplay: string;
  endDisplay: string;
  sampleTime24: string;
  badgeColor: string;
}

/**
 * Automated QR Attendance Time Windows:
 * - 06:00 AM – 07:10 AM => Morning OT (Day Shift OT)
 * - 07:30 AM – 09:30 AM => General Day Shift (Day General)
 * - 06:00 PM – 07:10 PM => Night Shift OT (Night OT)
 * - 07:30 PM – 09:30 PM => Night General Shift (Night General)
 */
export const QR_SCAN_WINDOWS: QRScanWindowSpec[] = [
  {
    slot: 'Morning OT',
    label: 'Morning OT (Day Shift OT)',
    shift: 'Day Shift',
    category: 'OT',
    startMinutes: 6 * 60, // 06:00
    endMinutes: 7 * 60 + 10, // 07:10
    startDisplay: '06:00 AM',
    endDisplay: '07:10 AM',
    sampleTime24: '06:30',
    badgeColor: 'amber',
  },
  {
    slot: 'Day General',
    label: 'General Shift (Day Shift)',
    shift: 'Day Shift',
    category: 'General',
    startMinutes: 7 * 60 + 30, // 07:30
    endMinutes: 9 * 60 + 30, // 09:30
    startDisplay: '07:30 AM',
    endDisplay: '09:30 AM',
    sampleTime24: '08:15',
    badgeColor: 'emerald',
  },
  {
    slot: 'Night OT',
    label: 'Night Shift OT',
    shift: 'Night Shift',
    category: 'OT',
    startMinutes: 18 * 60, // 18:00 (6:00 PM)
    endMinutes: 19 * 60 + 10, // 19:10 (7:10 PM)
    startDisplay: '06:00 PM',
    endDisplay: '07:10 PM',
    sampleTime24: '18:30',
    badgeColor: 'purple',
  },
  {
    slot: 'Night General',
    label: 'Night General Shift',
    shift: 'Night Shift',
    category: 'General',
    startMinutes: 19 * 60 + 30, // 19:30 (7:30 PM)
    endMinutes: 21 * 60 + 30, // 21:30 (9:30 PM)
    startDisplay: '07:30 PM',
    endDisplay: '09:30 PM',
    sampleTime24: '20:15',
    badgeColor: 'indigo',
  },
];

export interface DetectedScanWindow {
  matched: boolean;
  slot: AttendanceScanSlot | null;
  label: string;
  shift: ShiftType | null;
  category: AttendanceCategory | null;
  windowRange: string;
  nextWindowHint: string;
}

export const getLocalTodayDate = (): string => {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
};

export const getLocalCurrentTime24 = (): string => {
  const d = new Date();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
};

export const formatDateDDMMYYYY = (isoDate: string): string => {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}-${parts[1]}-${parts[0]}`;
};

export const formatTime12Hour = (time24?: string): string => {
  if (!time24) return '—';
  const [hStr, mStr] = time24.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return time24;
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${period}`;
};

/**
 * Automatically detects Morning OT, Day General, Night OT, or Night General
 * from a 24-hour "HH:MM" timestamp.
 */
export const detectShiftSlotFromTime = (timeHHMM: string): DetectedScanWindow => {
  const parts = timeHHMM.trim().split(':');
  const hours = Number(parts[0]);
  const minutes = Number(parts[1]);

  if (Number.isNaN(hours) || Number.isNaN(minutes) || hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
    return {
      matched: false,
      slot: null,
      label: 'Invalid Time',
      shift: null,
      category: null,
      windowRange: '—',
      nextWindowHint: 'Provide a valid HH:MM time to detect shift window.',
    };
  }

  const totalMins = hours * 60 + minutes;
  const hit = QR_SCAN_WINDOWS.find((w) => totalMins >= w.startMinutes && totalMins <= w.endMinutes);

  if (hit) {
    return {
      matched: true,
      slot: hit.slot,
      label: hit.label,
      shift: hit.shift,
      category: hit.category,
      windowRange: `${hit.startDisplay} – ${hit.endDisplay}`,
      nextWindowHint: `Auto-detected as ${hit.label}`,
    };
  }

  // Compute helpful next upcoming scan window
  const upcoming = QR_SCAN_WINDOWS.find((w) => w.startMinutes > totalMins) || QR_SCAN_WINDOWS[0];
  return {
    matched: false,
    slot: null,
    label: 'Outside Scheduled Scan Window',
    shift: null,
    category: null,
    windowRange: `${formatTime12Hour(timeHHMM)} (Not in active window)`,
    nextWindowHint: `Next window: ${upcoming.label} (${upcoming.startDisplay} – ${upcoming.endDisplay})`,
  };
};

export const getWindowSpecBySlot = (slot: AttendanceScanSlot): QRScanWindowSpec => {
  return QR_SCAN_WINDOWS.find((w) => w.slot === slot) || QR_SCAN_WINDOWS[1];
};

export const formatCountdown = (totalSeconds: number): string => {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
  }
  return `${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
};

export type WindowLockState = 'OPEN' | 'UPCOMING' | 'CLOSED';

export interface WindowLiveStatus {
  spec: QRScanWindowSpec;
  state: WindowLockState;
  statusLabel: string;
  countdownText: string;
}

export interface LiveScheduleState {
  currentTime24: string;
  activeWindow: QRScanWindowSpec | null;
  isScannerLocked: boolean;
  nextWindow: {
    spec: QRScanWindowSpec;
    isTomorrow: boolean;
    secondsUntilOpen: number;
    countdownText: string;
    opensAtLabel: string;
  };
  windows: WindowLiveStatus[];
}

/**
 * Evaluates all 4 shift scan windows against the live system clock.
 * Strictly ONLY the currently matching window is OPEN; all others are LOCKED
 * until their exact start time arrives.
 */
export const getLiveWindowScheduleStatus = (now: Date): LiveScheduleState => {
  const hours = now.getHours();
  const minutes = now.getMinutes();
  const seconds = now.getSeconds();
  const currentSecondsOfDay = hours * 3600 + minutes * 60 + seconds;
  const currentTime24 = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
  const secondsPerDay = 24 * 3600;

  let activeWindow: QRScanWindowSpec | null = null;

  const windows: WindowLiveStatus[] = QR_SCAN_WINDOWS.map((spec) => {
    const startSec = spec.startMinutes * 60;
    // Inclusive through the full end minute (e.g., 07:10:59 closes at 07:11:00)
    const endExclusiveSec = (spec.endMinutes + 1) * 60;

    if (currentSecondsOfDay >= startSec && currentSecondsOfDay < endExclusiveSec) {
      activeWindow = spec;
      const remaining = endExclusiveSec - currentSecondsOfDay;
      return {
        spec,
        state: 'OPEN',
        statusLabel: 'OPEN NOW · SCANNING ENABLED',
        countdownText: `Closes in ${formatCountdown(remaining)}`,
      };
    }

    if (currentSecondsOfDay < startSec) {
      const untilOpen = startSec - currentSecondsOfDay;
      return {
        spec,
        state: 'UPCOMING',
        statusLabel: `LOCKED UNTIL ${spec.startDisplay}`,
        countdownText: `Opens in ${formatCountdown(untilOpen)}`,
      };
    }

    const untilTomorrow = secondsPerDay - currentSecondsOfDay + startSec;
    return {
      spec,
      state: 'CLOSED',
      statusLabel: `CLOSED · ENDED ${spec.endDisplay}`,
      countdownText: `Next tomorrow in ${formatCountdown(untilTomorrow)}`,
    };
  });

  // Determine next upcoming window (for live lock countdown banner)
  const upcomingToday = QR_SCAN_WINDOWS.find((spec) => spec.startMinutes * 60 > currentSecondsOfDay);
  let nextSpec: QRScanWindowSpec;
  let isTomorrow = false;
  let secondsUntilOpen = 0;

  if (upcomingToday) {
    nextSpec = upcomingToday;
    isTomorrow = false;
    secondsUntilOpen = upcomingToday.startMinutes * 60 - currentSecondsOfDay;
  } else {
    nextSpec = QR_SCAN_WINDOWS[0];
    isTomorrow = true;
    secondsUntilOpen = secondsPerDay - currentSecondsOfDay + nextSpec.startMinutes * 60;
  }

  return {
    currentTime24,
    activeWindow,
    isScannerLocked: activeWindow === null,
    nextWindow: {
      spec: nextSpec,
      isTomorrow,
      secondsUntilOpen,
      countdownText: formatCountdown(secondsUntilOpen),
      opensAtLabel: `${isTomorrow ? 'Tomorrow ' : 'Today '}${nextSpec.startDisplay}`,
    },
    windows,
  };
};

/**
 * Generates or returns the canonical QR Batch Code for an employee.
 */
export const getEmployeeBatchCode = (emp: Pick<EmployeeMember, 'id' | 'batchCode'>): string => {
  if (emp.batchCode && emp.batchCode.trim()) {
    return emp.batchCode.trim().toUpperCase();
  }
  const normalized = emp.id.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  return `BCH-${normalized}`;
};

/**
 * Resolves a scanned QR payload (raw batch code, Employee ID, prefix string, or JSON payload)
 * to a matching EmployeeMember.
 */
export const resolveEmployeeByBatchCode = (
  rawQrText: string,
  employees: EmployeeMember[]
): EmployeeMember | undefined => {
  const cleaned = rawQrText.trim();
  if (!cleaned) return undefined;

  const candidateTokens = new Set<string>();
  candidateTokens.add(cleaned.toLowerCase());

  // Attempt JSON payload decode (e.g. {"batchCode":"BCH-102","empId":"EMP-102"})
  if (cleaned.startsWith('{') && cleaned.endsWith('}')) {
    try {
      const parsed = JSON.parse(cleaned);
      if (typeof parsed.batchCode === 'string') candidateTokens.add(parsed.batchCode.trim().toLowerCase());
      if (typeof parsed.batch === 'string') candidateTokens.add(parsed.batch.trim().toLowerCase());
      if (typeof parsed.employeeId === 'string') candidateTokens.add(parsed.employeeId.trim().toLowerCase());
      if (typeof parsed.empId === 'string') candidateTokens.add(parsed.empId.trim().toLowerCase());
      if (typeof parsed.id === 'string') candidateTokens.add(parsed.id.trim().toLowerCase());
    } catch {
      // Fall through to string matching
    }
  }

  // Handle key:value or delimiter formats like "BATCH:BCH-102|EMP:EMP-102"
  cleaned.split(/[\s|,;/]+/).forEach((part) => {
    const t = part.trim().toLowerCase();
    if (!t) return;
    candidateTokens.add(t);
    if (t.includes(':')) {
      const afterColon = t.split(':').slice(1).join(':').trim();
      if (afterColon) candidateTokens.add(afterColon);
    }
    if (t.includes('=')) {
      const afterEq = t.split('=').slice(1).join('=').trim();
      if (afterEq) candidateTokens.add(afterEq);
    }
  });

  return employees.find((emp) => {
    const empIdLower = emp.id.trim().toLowerCase();
    const batchLower = getEmployeeBatchCode(emp).toLowerCase();
    const explicitBatch = (emp.batchCode || '').trim().toLowerCase();
    return (
      candidateTokens.has(batchLower) ||
      (explicitBatch && candidateTokens.has(explicitBatch)) ||
      candidateTokens.has(empIdLower)
    );
  });
};

export const getRecordCategory = (rec: AttendanceRecord): AttendanceCategory => {
  if (rec.attendanceCategory) return rec.attendanceCategory;
  if (rec.scanSlot === 'Morning OT' || rec.scanSlot === 'Night OT') return 'OT';
  return 'General';
};

export const getRecordSlot = (rec: AttendanceRecord): AttendanceScanSlot => {
  if (rec.scanSlot) return rec.scanSlot;
  const isNight = rec.shift === 'Night Shift';
  const isOT = rec.attendanceCategory === 'OT';
  if (isNight) return isOT ? 'Night OT' : 'Night General';
  return isOT ? 'Morning OT' : 'Day General';
};

export const getRecordShiftGroup = (rec: AttendanceRecord): 'Day' | 'Night' => {
  const slot = getRecordSlot(rec);
  return slot === 'Night OT' || slot === 'Night General' ? 'Night' : 'Day';
};
