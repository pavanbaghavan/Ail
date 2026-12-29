import { AttendanceCategory, AttendanceRecord, AttendanceStatus, ShiftType } from '../types';

/**
 * Standard Actual Shift Timing Policy:
 * - Day Shift / General Shift: 09:00 to 17:45 (9:00 AM – 5:45 PM = 8h 45m = 525 mins)
 * - Night Shift: 21:00 to 05:45 next day (9:00 PM – 5:45 AM = 8h 45m = 525 mins)
 *
 * Any worked duration OUTSIDE the actual shift timing is automatically counted as OT hours.
 */
export const STANDARD_DAY_SHIFT_START_MIN = 9 * 60; // 09:00 (540)
export const STANDARD_DAY_SHIFT_END_MIN = 17 * 60 + 45; // 17:45 (1065)

export const STANDARD_NIGHT_SHIFT_START_MIN = 21 * 60; // 21:00 (1260)
export const STANDARD_NIGHT_SHIFT_END_MIN = (24 + 5) * 60 + 45; // 05:45 next day (1785)

export const STANDARD_SHIFT_DURATION_MIN = 525; // 8h 45m

export const getShiftWindowSpec = (
  shift: ShiftType
): {
  label: string;
  startHHMM: string;
  endHHMM: string;
  startMin: number;
  endMin: number;
  isNight: boolean;
} => {
  if (shift === 'Night Shift') {
    return {
      label: '21:00 – 05:45 (9:00 PM – 5:45 AM)',
      startHHMM: '21:00',
      endHHMM: '05:45',
      startMin: STANDARD_NIGHT_SHIFT_START_MIN,
      endMin: STANDARD_NIGHT_SHIFT_END_MIN,
      isNight: true,
    };
  }
  return {
    label: '09:00 – 17:45 (9:00 AM – 5:45 PM)',
    startHHMM: '09:00',
    endHHMM: '17:45',
    startMin: STANDARD_DAY_SHIFT_START_MIN,
    endMin: STANDARD_DAY_SHIFT_END_MIN,
    isNight: false,
  };
};

export const parseHHMMToMinutes = (timeStr?: string): number | null => {
  if (!timeStr || typeof timeStr !== 'string') return null;
  const trimmed = timeStr.trim();
  const match = trimmed.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const h = parseInt(match[1], 10);
  const m = parseInt(match[2], 10);
  if (Number.isNaN(h) || Number.isNaN(m) || h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
};

export interface CalculatedOTMetrics {
  inTime: string;
  outTime: string;
  hasInTime: boolean;
  hasOutTime: boolean;
  shiftWindowLabel: string;
  regularMinutes: number;
  preShiftOtMinutes: number;
  postShiftOtMinutes: number;
  otMinutes: number;
  otHours: number;
  totalWorkedMinutes: number;
}

/**
 * Calculates exact Regular Shift minutes and OT minutes from Punch In & Punch Out times
 * relative to the actual shift timing (09:00–17:45 for Day/General, 21:00–05:45 for Night).
 * Everything outside the actual shift timing is OT.
 */
export const calculateAttendanceOT = (params: {
  shift: ShiftType;
  inTime?: string;
  outTime?: string;
  status?: AttendanceStatus;
  fallbackScanTime?: string;
  fallbackCategory?: AttendanceCategory;
}): CalculatedOTMetrics => {
  const spec = getShiftWindowSpec(params.shift);
  const rawIn = (params.inTime || params.fallbackScanTime || '').trim();
  const rawOut = (params.outTime || '').trim();

  if (
    params.status === 'Absent' ||
    params.status === 'Leave' ||
    params.status === 'Emergency Leave' ||
    params.status === 'Suspended'
  ) {
    return {
      inTime: rawIn,
      outTime: rawOut,
      hasInTime: Boolean(parseHHMMToMinutes(rawIn) !== null),
      hasOutTime: Boolean(parseHHMMToMinutes(rawOut) !== null),
      shiftWindowLabel: spec.label,
      regularMinutes: 0,
      preShiftOtMinutes: 0,
      postShiftOtMinutes: 0,
      otMinutes: 0,
      otHours: 0,
      totalWorkedMinutes: 0,
    };
  }

  const parsedIn = parseHHMMToMinutes(rawIn);
  const parsedOut = parseHHMMToMinutes(rawOut);

  if (parsedIn === null) {
    return {
      inTime: rawIn,
      outTime: rawOut,
      hasInTime: false,
      hasOutTime: parsedOut !== null,
      shiftWindowLabel: spec.label,
      regularMinutes: 0,
      preShiftOtMinutes: 0,
      postShiftOtMinutes: 0,
      otMinutes: 0,
      otHours: 0,
      totalWorkedMinutes: 0,
    };
  }

  // Normalize timeline: for Night Shift anchor day at 12:00 noon so 21:00 -> 05:45 is continuous
  let inMin = parsedIn;
  if (spec.isNight && inMin < 12 * 60) {
    inMin += 24 * 60;
  }

  // If Out Time is not yet recorded, compute pre-shift OT accrued before actual shift start
  if (parsedOut === null) {
    const preShiftOtMinutes = inMin < spec.startMin ? spec.startMin - inMin : 0;
    const otHours = Math.round((preShiftOtMinutes / 60) * 100) / 100;
    return {
      inTime: rawIn,
      outTime: '',
      hasInTime: true,
      hasOutTime: false,
      shiftWindowLabel: spec.label,
      regularMinutes: 0,
      preShiftOtMinutes,
      postShiftOtMinutes: 0,
      otMinutes: preShiftOtMinutes,
      otHours,
      totalWorkedMinutes: preShiftOtMinutes,
    };
  }

  let outMin = parsedOut;
  if (spec.isNight && outMin < 12 * 60) {
    outMin += 24 * 60;
  }
  if (outMin <= inMin) {
    outMin += 24 * 60;
  }

  const totalWorkedMinutes = Math.max(0, Math.min(24 * 60, outMin - inMin));
  const clampedOut = inMin + totalWorkedMinutes;

  const regularMinutes = Math.max(
    0,
    Math.min(clampedOut, spec.endMin) - Math.max(inMin, spec.startMin)
  );
  const preShiftOtMinutes = Math.max(0, Math.min(clampedOut, spec.startMin) - inMin);
  const postShiftOtMinutes = Math.max(0, clampedOut - Math.max(inMin, spec.endMin));
  const otMinutes = preShiftOtMinutes + postShiftOtMinutes;
  const otHours = Math.round((otMinutes / 60) * 100) / 100;

  return {
    inTime: rawIn,
    outTime: rawOut,
    hasInTime: true,
    hasOutTime: true,
    shiftWindowLabel: spec.label,
    regularMinutes,
    preShiftOtMinutes,
    postShiftOtMinutes,
    otMinutes,
    otHours,
    totalWorkedMinutes,
  };
};

export const getRecordOtMetrics = (rec: AttendanceRecord): CalculatedOTMetrics => {
  return calculateAttendanceOT({
    shift: rec.shift,
    inTime: rec.inTime,
    outTime: rec.outTime,
    status: rec.status,
    fallbackScanTime: rec.scanTime,
    fallbackCategory: rec.attendanceCategory,
  });
};

export const formatMinutesHM = (totalMins: number): string => {
  const safe = Math.max(0, Math.round(totalMins));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (h === 0 && m === 0) return '0h';
  if (m === 0) return `${h}h`;
  if (h === 0) return `${m}m`;
  return `${h}h ${String(m).padStart(2, '0')}m`;
};

export const formatOtHours = (totalMins: number): string => {
  const hrs = Math.max(0, totalMins) / 60;
  return `${hrs.toFixed(2).replace(/\.00$/, '')}h`;
};

export interface EmployeeOtSummaryRow {
  employeeId: string;
  employeeName: string;
  designation: string;
  shed: string;
  line: string;
  shift: ShiftType;
  totalDays: number;
  otDays: number;
  preShiftOtMinutes: number;
  postShiftOtMinutes: number;
  otMinutes: number;
  otHours: number;
  regularMinutes: number;
  latestDate: string;
  latestInTime: string;
  latestOutTime: string;
  latestRecordId: string;
}

export interface ShiftOtBucket {
  shift: ShiftType;
  windowLabel: string;
  otMinutes: number;
  otHours: number;
  regularMinutes: number;
  recordsCount: number;
  otRecordsCount: number;
  uniqueEmployees: number;
}

export interface ShedOtBucket {
  shed: string;
  otMinutes: number;
  otHours: number;
  recordsCount: number;
  otRecordsCount: number;
  uniqueEmployees: number;
}

export interface AggregatedOtSummary {
  totalOtMinutes: number;
  totalOtHours: number;
  totalPreShiftOtMinutes: number;
  totalPostShiftOtMinutes: number;
  totalRegularMinutes: number;
  otRecordsCount: number;
  uniqueOtEmployees: number;
  totalEmployees: number;
  avgOtHoursPerOtEmployee: number;
  byShift: ShiftOtBucket[];
  byShed: ShedOtBucket[];
  byEmployee: EmployeeOtSummaryRow[];
}

/**
 * Aggregates OT hours across Overall, Shift, Shed, and Each Employee
 * from any filtered set of AttendanceRecords.
 */
export const aggregateOtSummary = (
  records: AttendanceRecord[],
  knownSheds: string[] = []
): AggregatedOtSummary => {
  let totalOtMinutes = 0;
  let totalPreShiftOtMinutes = 0;
  let totalPostShiftOtMinutes = 0;
  let totalRegularMinutes = 0;
  let otRecordsCount = 0;

  const allEmpIds = new Set<string>();
  const otEmpIds = new Set<string>();

  const shiftMap = new Map<
    ShiftType,
    {
      otMinutes: number;
      regularMinutes: number;
      recordsCount: number;
      otRecordsCount: number;
      empSet: Set<string>;
    }
  >();
  (['Day Shift', 'Night Shift', 'General Shift'] as ShiftType[]).forEach((s) => {
    shiftMap.set(s, {
      otMinutes: 0,
      regularMinutes: 0,
      recordsCount: 0,
      otRecordsCount: 0,
      empSet: new Set(),
    });
  });

  const shedMap = new Map<
    string,
    {
      otMinutes: number;
      recordsCount: number;
      otRecordsCount: number;
      empSet: Set<string>;
    }
  >();
  knownSheds.forEach((sh) => {
    if (sh) {
      shedMap.set(sh, { otMinutes: 0, recordsCount: 0, otRecordsCount: 0, empSet: new Set() });
    }
  });

  const empMap = new Map<string, EmployeeOtSummaryRow>();

  records.forEach((rec) => {
    if (rec.isDropped) return;
    const m = getRecordOtMetrics(rec);
    const empKey = rec.employeeId.trim().toLowerCase();
    const shedKey = rec.shed || 'Shed 1';
    const shiftKey: ShiftType = rec.shift || 'Day Shift';

    allEmpIds.add(empKey);
    totalOtMinutes += m.otMinutes;
    totalPreShiftOtMinutes += m.preShiftOtMinutes;
    totalPostShiftOtMinutes += m.postShiftOtMinutes;
    totalRegularMinutes += m.regularMinutes;

    if (m.otMinutes > 0) {
      otRecordsCount += 1;
      otEmpIds.add(empKey);
    }

    // Shift bucket
    const sb = shiftMap.get(shiftKey) || {
      otMinutes: 0,
      regularMinutes: 0,
      recordsCount: 0,
      otRecordsCount: 0,
      empSet: new Set<string>(),
    };
    sb.otMinutes += m.otMinutes;
    sb.regularMinutes += m.regularMinutes;
    sb.recordsCount += 1;
    if (m.otMinutes > 0) {
      sb.otRecordsCount += 1;
      sb.empSet.add(empKey);
    }
    shiftMap.set(shiftKey, sb);

    // Shed bucket
    const shb = shedMap.get(shedKey) || {
      otMinutes: 0,
      recordsCount: 0,
      otRecordsCount: 0,
      empSet: new Set<string>(),
    };
    shb.otMinutes += m.otMinutes;
    shb.recordsCount += 1;
    if (m.otMinutes > 0) {
      shb.otRecordsCount += 1;
      shb.empSet.add(empKey);
    }
    shedMap.set(shedKey, shb);

    // Employee bucket
    const existingEmp = empMap.get(empKey);
    if (!existingEmp) {
      empMap.set(empKey, {
        employeeId: rec.employeeId,
        employeeName: rec.employeeName,
        designation: rec.designation,
        shed: shedKey,
        line: rec.line,
        shift: shiftKey,
        totalDays: 1,
        otDays: m.otMinutes > 0 ? 1 : 0,
        preShiftOtMinutes: m.preShiftOtMinutes,
        postShiftOtMinutes: m.postShiftOtMinutes,
        otMinutes: m.otMinutes,
        otHours: Math.round((m.otMinutes / 60) * 100) / 100,
        regularMinutes: m.regularMinutes,
        latestDate: rec.date,
        latestInTime: m.inTime,
        latestOutTime: m.outTime,
        latestRecordId: rec.id,
      });
    } else {
      existingEmp.totalDays += 1;
      if (m.otMinutes > 0) existingEmp.otDays += 1;
      existingEmp.preShiftOtMinutes += m.preShiftOtMinutes;
      existingEmp.postShiftOtMinutes += m.postShiftOtMinutes;
      existingEmp.otMinutes += m.otMinutes;
      existingEmp.otHours = Math.round((existingEmp.otMinutes / 60) * 100) / 100;
      existingEmp.regularMinutes += m.regularMinutes;
      if (rec.date >= existingEmp.latestDate) {
        existingEmp.latestDate = rec.date;
        existingEmp.latestInTime = m.inTime;
        existingEmp.latestOutTime = m.outTime;
        existingEmp.latestRecordId = rec.id;
        existingEmp.shift = shiftKey;
        existingEmp.shed = shedKey;
        existingEmp.line = rec.line;
      }
    }
  });

  const byShift: ShiftOtBucket[] = Array.from(shiftMap.entries()).map(([shift, val]) => ({
    shift,
    windowLabel: getShiftWindowSpec(shift).label,
    otMinutes: val.otMinutes,
    otHours: Math.round((val.otMinutes / 60) * 100) / 100,
    regularMinutes: val.regularMinutes,
    recordsCount: val.recordsCount,
    otRecordsCount: val.otRecordsCount,
    uniqueEmployees: val.empSet.size,
  }));

  const byShed: ShedOtBucket[] = Array.from(shedMap.entries())
    .map(([shed, val]) => ({
      shed,
      otMinutes: val.otMinutes,
      otHours: Math.round((val.otMinutes / 60) * 100) / 100,
      recordsCount: val.recordsCount,
      otRecordsCount: val.otRecordsCount,
      uniqueEmployees: val.empSet.size,
    }))
    .sort((a, b) => b.otMinutes - a.otMinutes || a.shed.localeCompare(b.shed));

  const byEmployee = Array.from(empMap.values()).sort(
    (a, b) => b.otMinutes - a.otMinutes || a.employeeName.localeCompare(b.employeeName)
  );

  const totalOtHours = Math.round((totalOtMinutes / 60) * 100) / 100;
  const avgOtHoursPerOtEmployee =
    otEmpIds.size > 0 ? Math.round((totalOtHours / otEmpIds.size) * 100) / 100 : 0;

  return {
    totalOtMinutes,
    totalOtHours,
    totalPreShiftOtMinutes,
    totalPostShiftOtMinutes,
    totalRegularMinutes,
    otRecordsCount,
    uniqueOtEmployees: otEmpIds.size,
    totalEmployees: allEmpIds.size,
    avgOtHoursPerOtEmployee,
    byShift,
    byShed,
    byEmployee,
  };
};
