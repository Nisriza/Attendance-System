import writeXlsxFile, { type SheetData } from 'write-excel-file/universal';
import { AttendanceRecord } from '../types/index.ts';
import { SubmissionFlags } from './audit.ts';

interface ColumnWidth {
  width?: number;
}

const HEADERS = [
  'Student',
  'Status',
  'Clock In Time',
  'Clock In Latitude',
  'Clock In Longitude',
  'Clock In Accuracy (m)',
  'Clock In Device',
  'Clock In IP',
  'Clock Out Time',
  'Clock Out Latitude',
  'Clock Out Longitude',
  'Clock Out Accuracy (m)',
  'Clock Out Device',
  'Clock Out IP',
  'Duration',
  'Flags',
  'Report Gating',
];

const COLUMN_WIDTHS: ColumnWidth[] = [
  { width: 24 },
  { width: 22 },
  { width: 24 },
  { width: 18 },
  { width: 18 },
  { width: 20 },
  { width: 26 },
  { width: 20 },
  { width: 24 },
  { width: 18 },
  { width: 18 },
  { width: 20 },
  { width: 26 },
  { width: 20 },
  { width: 14 },
  { width: 34 },
  { width: 18 },
];

function formatDuration(mins?: number): string {
  if (!mins) return '';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h === 0 ? `${m}m` : `${h}h ${m}m`;
}

function formatTimestamp(value?: string): string {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString();
}

function formatCoordinate(value?: number): number | string {
  return typeof value === 'number' && Number.isFinite(value)
    ? Number(value.toFixed(5))
    : '';
}

function formatFlags(flags?: SubmissionFlags): string {
  if (!flags) return '';
  const parts: string[] = [];
  if (flags.sharedDevice) parts.push('Shared device');
  if (flags.sharedIp) parts.push('Shared IP');
  if (flags.sharedBoth) parts.push('Same device + IP');
  const peers = [...new Set([...flags.devicePeers, ...flags.ipPeers])];
  if (peers.length > 0) parts.push(`Also: ${peers.join(', ')}`);
  return parts.join('; ');
}

function buildSheetData(
  records: AttendanceRecord[],
  attendanceFlags: Map<string, SubmissionFlags>
): SheetData {
  const headerRow = HEADERS.map((header) => ({ value: header, fontWeight: 'bold' as const }));
  const rows: SheetData = [headerRow];

  records.forEach((rec) => {
    const inLat = rec.clock_in_lat || rec.latitude;
    const inLng = rec.clock_in_lng || rec.longitude;
    const inAcc = rec.clock_in_accuracy || rec.accuracy_meters;
    const inTime = rec.clock_in_time || rec.server_timestamp;

    const isOut = rec.status === 'clocked_out';
    const hasClockOut = Boolean(
      isOut && rec.clock_out_time && rec.clock_out_lat !== undefined && rec.clock_out_lng !== undefined
    );

    const status =
      rec.status === 'clocked_out'
        ? 'Completed'
        : rec.status === 'forgot_clock_out'
          ? 'Forgot to Clock Out'
          : 'Active Clock-In';

    rows.push([
      rec.student_name,
      status,
      formatTimestamp(inTime),
      formatCoordinate(inLat),
      formatCoordinate(inLng),
      typeof inAcc === 'number' && Number.isFinite(inAcc) ? Math.round(inAcc) : '',
      rec.clock_in_device_label || 'Unknown device',
      rec.clock_in_ip || '',
      hasClockOut ? formatTimestamp(rec.clock_out_time) : '',
      hasClockOut ? formatCoordinate(rec.clock_out_lat) : '',
      hasClockOut ? formatCoordinate(rec.clock_out_lng) : '',
      hasClockOut && typeof rec.clock_out_accuracy === 'number'
        ? Math.round(rec.clock_out_accuracy)
        : '',
      hasClockOut ? rec.clock_out_device_label || '' : '',
      hasClockOut ? rec.clock_out_ip || '' : '',
      formatDuration(rec.duration_minutes),
      formatFlags(attendanceFlags.get(rec.id)),
      rec.report_submitted ? 'Report Submitted' : 'Report Pending',
    ]);
  });

  return rows;
}

function currentDateStamp(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Export the supplied attendance records as a real .xlsx file in the browser. */
export async function exportAttendanceRecords(
  records: AttendanceRecord[],
  attendanceFlags: Map<string, SubmissionFlags>
): Promise<void> {
  const sheetData = buildSheetData(records, attendanceFlags);
  const blob = await writeXlsxFile(sheetData, {
    sheet: 'Attendance Records',
    columns: COLUMN_WIDTHS,
    stickyRowsCount: 1,
  }).toBlob();

  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = `attendance-records-${currentDateStamp()}.xlsx`;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}
