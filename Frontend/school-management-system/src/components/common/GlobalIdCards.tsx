import React from 'react';
import { Camera, Heart, MapPin, Phone, User } from 'lucide-react';
import {
  StaffIdCardConfig,
  StudentIdCardConfig,
  buildDeterministicQrMatrix,
  formatReadableCardDate,
} from '../../utils/idCardTemplates';
import { resolveMediaUrl } from '../../utils/mediaUtils';

export interface IdCardSchoolData {
  name?: string;
  tagline?: string;
  address?: string;
  phone?: string;
  email?: string;
  website?: string;
  principalName?: string;
  academicYear?: string;
  logoUrl?: string;
}

export interface NormalizedStudentCardData {
  fullName: string;
  studentId: string;
  admissionNo?: string;
  rollNo?: string;
  classSection?: string;
  dob?: string;
  bloodGroup?: string;
  address?: string;
  emergencyContact?: string;
  fatherName?: string;
  fatherPhone?: string;
  motherName?: string;
  motherPhone?: string;
  branch?: string;
  academicYear?: string;
  isHosteller?: boolean;
  hostelText?: string;
  transportText?: string;
  photoUrl?: string;
}

export interface NormalizedStaffCardData {
  fullName: string;
  employeeId: string;
  designation: string;
  department: string;
  joiningDate?: string;
  phone?: string;
  email?: string;
  emergencyContact?: string;
  bloodGroup?: string;
  branch?: string;
  address?: string;
  photoUrl?: string;
}

export function buildNormalizedStudentCardData(params: {
  student: any;
  matchingAdmission?: any;
  transportAllocation?: any;
  schoolProfile?: IdCardSchoolData;
}): NormalizedStudentCardData {
  const { student: liveStudent, matchingAdmission, transportAllocation, schoolProfile } = params;
  const studentIdResolved = liveStudent?.rollNo?.toUpperCase().startsWith('STU-')
    ? liveStudent.rollNo
    : liveStudent?.admissionNo?.toUpperCase().startsWith('STU-')
      ? liveStudent.admissionNo
      : liveStudent?.studentId || liveStudent?.admissionNo || liveStudent?.rollNo || liveStudent?.id || '';

  const isHosteller =
    liveStudent?.studentType === 'Hosteller' ||
    liveStudent?.studentType === 'Residential' ||
    matchingAdmission?.studentType === 'Hosteller' ||
    matchingAdmission?.studentType === 'Residential';

  const assignedRouteName =
    transportAllocation?.routeName ||
    liveStudent?.busRoute ||
    matchingAdmission?.busRoute ||
    '';

  const assignedPickupPoint =
    transportAllocation?.pickupPoint ||
    liveStudent?.pickupPoint ||
    matchingAdmission?.pickupPoint ||
    '';

  const hostelBlock = liveStudent?.hostelBlock || matchingAdmission?.hostelBlock;
  const hostelText = hostelBlock
    ? `${hostelBlock}${liveStudent?.hostelRoom ? ` (Rm ${liveStudent.hostelRoom})` : ''}`
    : 'Hostel Resident';

  const transportText =
    assignedRouteName && assignedRouteName !== 'None' && assignedRouteName !== 'N/A' && assignedRouteName !== 'Not Assigned'
      ? `${assignedRouteName}${assignedPickupPoint ? ` (${assignedPickupPoint})` : ''}`
      : 'Self Transport';

  return {
    fullName: `${liveStudent?.firstName || ''} ${liveStudent?.lastName || ''}`.trim() || liveStudent?.name || '',
    studentId: String(studentIdResolved || ''),
    admissionNo: liveStudent?.admissionNo,
    rollNo: liveStudent?.rollNo,
    classSection: liveStudent?.className
      ? `${liveStudent.className}${liveStudent.section ? `-${liveStudent.section}` : ''}`
      : '',
    dob: liveStudent?.dob || matchingAdmission?.dob || '',
    bloodGroup: liveStudent?.bloodGroup || matchingAdmission?.bloodGroup || '',
    address: liveStudent?.address || matchingAdmission?.address || schoolProfile?.address || '',
    emergencyContact:
      liveStudent?.fatherPhone ||
      liveStudent?.emergencyContact ||
      matchingAdmission?.phone ||
      liveStudent?.motherPhone ||
      liveStudent?.phone ||
      '',
    fatherName: liveStudent?.fatherName || matchingAdmission?.parentName || '',
    fatherPhone: liveStudent?.fatherPhone || matchingAdmission?.phone || '',
    motherName: liveStudent?.motherName || matchingAdmission?.motherName || '',
    motherPhone: liveStudent?.motherPhone || matchingAdmission?.motherPhone || liveStudent?.alternatePhone || '',
    branch: liveStudent?.branch || matchingAdmission?.branch || '',
    academicYear: liveStudent?.academicYear || schoolProfile?.academicYear || '',
    isHosteller,
    hostelText,
    transportText,
    photoUrl: resolveMediaUrl(liveStudent?.avatar || matchingAdmission?.avatar || ''),
  };
}

export function buildNormalizedStaffCardData(params: {
  staff: any;
  schoolProfile?: IdCardSchoolData;
}): NormalizedStaffCardData {
  const { staff, schoolProfile } = params;
  const docs = Array.isArray(staff?.documents) ? staff.documents : [];
  const photoDoc = docs.find((d: any) =>
    /photo|profile/i.test(`${d?.title || d?.documentTitle || ''} ${d?.type || d?.documentType || ''}`)
  );
  const rawAvatar = staff?.avatar || staff?.profilePhoto || staff?.photo?.fileUrl || photoDoc?.fileUrl || '';

  return {
    fullName:
      `${staff?.firstName || ''} ${staff?.lastName || ''}`.trim() ||
      staff?.name ||
      '',
    employeeId: String(
      staff?.empId || staff?.employeeId || staff?.teacherCode || staff?.employeeCode || staff?.id || ''
    ),
    designation: staff?.designation || staff?.role || '',
    department: staff?.department || '',
    joiningDate: staff?.joiningDate || '',
    phone: staff?.phone || staff?.mobileNumber || staff?.mobile || '',
    email: staff?.email || schoolProfile?.email || '',
    emergencyContact:
      staff?.emergencyContactPhone ||
      staff?.alternateMobile ||
      staff?.alternateMobileNumber ||
      staff?.alternatePhone ||
      staff?.phone ||
      '',
    bloodGroup: staff?.bloodGroup || '',
    branch: staff?.branch || '',
    address: staff?.residentialAddress || staff?.address || schoolProfile?.address || '',
    photoUrl: rawAvatar ? resolveMediaUrl(rawAvatar) : '',
  };
}

export const IdBarcodeSvg: React.FC<{ value: string; className?: string }> = ({
  value,
  className = 'h-7 w-32 text-slate-900',
}) => {
  const clean = (value || 'ID').toUpperCase();
  const bars: React.ReactNode[] = [];
  let x = 2;
  for (let i = 0; i < clean.length; i++) {
    const c = clean.charCodeAt(i);
    const w1 = (c % 3) + 1;
    const w2 = ((c >> 1) % 2) + 1;
    bars.push(<rect key={`a-${i}`} x={x} y="0" width={w1} height="24" fill="currentColor" />);
    x += w1 + 1.5;
    bars.push(<rect key={`b-${i}`} x={x} y="0" width={w2} height="24" fill="currentColor" />);
    x += w2 + 2;
  }
  return (
    <div className="flex flex-col items-center">
      <svg viewBox={`0 0 ${Math.max(x + 2, 120)} 24`} className={className}>
        {bars}
      </svg>
      <span className="font-mono text-[7.5px] tracking-widest text-slate-600 font-bold mt-0.5 print:text-black">
        {clean}
      </span>
    </div>
  );
};

export const IdQrCodeSvg: React.FC<{ value: string; size?: number; color?: string }> = ({
  value,
  size = 44,
  color = '#0f172a',
}) => {
  const matrix = React.useMemo(() => buildDeterministicQrMatrix(value), [value]);
  const n = matrix.length;
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${n} ${n}`}
      className="bg-white p-0.5 rounded-sm shrink-0 print:bg-white"
      shapeRendering="crispEdges"
      aria-label={`QR Code for ${value}`}
    >
      <rect width={n} height={n} fill="#ffffff" />
      {matrix.map((row, r) =>
        row.map((on, c) =>
          on ? <rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill={color} /> : null
        )
      )}
    </svg>
  );
};

const SchoolLogoBadge: React.FC<{
  logoUrl?: string;
  schoolName?: string;
  sizeClass?: string;
  roundedClass?: string;
  bgClass?: string;
}> = ({
  logoUrl,
  schoolName,
  sizeClass = 'w-9 h-9',
  roundedClass = 'rounded-xl',
  bgClass = 'bg-white',
}) => {
  const resolved = logoUrl ? resolveMediaUrl(logoUrl) : '';
  const initials =
    (schoolName || 'SC')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0])
      .join('')
      .toUpperCase() || 'SC';

  if (resolved) {
    return (
      <div
        className={`${sizeClass} ${roundedClass} ${bgClass} p-0.5 shadow-sm shrink-0 flex items-center justify-center overflow-hidden`}
      >
        <img
          src={resolved}
          alt={schoolName || 'School Logo'}
          className="w-full h-full object-contain"
        />
      </div>
    );
  }
  return (
    <div
      className={`${sizeClass} ${roundedClass} ${bgClass} text-slate-800 font-black text-xs flex items-center justify-center shadow-sm shrink-0`}
    >
      {initials}
    </div>
  );
};

const CompactSignatureBlock: React.FC<{
  signatureImageUrl?: string;
  principalName?: string;
  showPrincipalName?: boolean;
  label?: string;
  color?: string;
  align?: 'center' | 'right';
}> = ({
  signatureImageUrl,
  principalName,
  showPrincipalName = true,
  label = 'Principal Signature',
  color = '#0f2942',
  align = 'right',
}) => {
  const resolvedSig = signatureImageUrl ? resolveMediaUrl(signatureImageUrl) : '';
  const alignClass = align === 'center' ? 'text-center items-center' : 'text-right items-end';
  const imgAlignClass = align === 'center' ? 'mx-auto' : 'ml-auto';

  return (
    <div className={`flex flex-col ${alignClass} shrink-0`}>
      <div className="h-6 flex items-end justify-end">
        {resolvedSig ? (
          <img
            src={resolvedSig}
            alt={label}
            className={`h-6 max-w-[92px] object-contain ${imgAlignClass}`}
          />
        ) : showPrincipalName && principalName ? (
          <span className="font-serif italic text-[9.5px] font-bold leading-none" style={{ color }}>
            {principalName}
          </span>
        ) : (
          <span className="w-20 inline-block" />
        )}
      </div>
      <p className="text-[6.5px] font-bold uppercase tracking-wider text-slate-500 border-t border-slate-300 pt-0.5 mt-0.5 min-w-[78px]">
        {label}
      </p>
    </div>
  );
};

function getAdaptiveIdCardMetrics(rowCount: number) {
  if (rowCount <= 1) {
    return {
      gridGap: 'gap-y-4',
      portraitText: 'text-[11.5px]',
      tableRowPad: 'py-3',
      tableText: 'text-[11px]',
      landscapeSpace: 'space-y-3',
      landscapeText: 'text-[12.5px]',
    };
  }
  if (rowCount === 2) {
    return {
      gridGap: 'gap-y-3.5',
      portraitText: 'text-[11px]',
      tableRowPad: 'py-2.5',
      tableText: 'text-[10.5px]',
      landscapeSpace: 'space-y-2.5',
      landscapeText: 'text-[12px]',
    };
  }
  if (rowCount === 3) {
    return {
      gridGap: 'gap-y-3',
      portraitText: 'text-[10.5px]',
      tableRowPad: 'py-2',
      tableText: 'text-[10px]',
      landscapeSpace: 'space-y-2',
      landscapeText: 'text-[11.5px]',
    };
  }
  if (rowCount === 4) {
    return {
      gridGap: 'gap-y-2.5',
      portraitText: 'text-[10px]',
      tableRowPad: 'py-1.5',
      tableText: 'text-[10px]',
      landscapeSpace: 'space-y-1.5',
      landscapeText: 'text-[11.5px]',
    };
  }
  return {
    gridGap: 'gap-y-1.5',
    portraitText: 'text-[9.5px]',
    tableRowPad: 'py-1.5',
    tableText: 'text-[9.5px]',
    landscapeSpace: 'space-y-1.5',
    landscapeText: 'text-[11px]',
  };
}

function parseInstructionLines(raw?: string): string[] {
  if (!raw || !raw.trim()) return [];
  return raw
    .split(/\r?\n|\s+(?=\d+[.)]\s+)/)
    .map((line) => line.trim())
    .filter(Boolean);
}

interface StudentIdCardRendererProps {
  student: NormalizedStudentCardData;
  school: IdCardSchoolData;
  config: StudentIdCardConfig;
  side: 'front' | 'back';
  onPhotoUpload?: (e: React.ChangeEvent<HTMLInputElement>) => void;
  printMode?: boolean;
}

export const StudentIdCardRenderer: React.FC<StudentIdCardRendererProps> = ({
  student,
  school,
  config,
  side,
  onPhotoUpload,
  printMode = false,
}) => {
  const waveGradId = `stu-wave-${React.useId().replace(/:/g, '')}`;
  const schoolName = school?.name || '';
  const isUsingSchoolAddress =
    !student.address ||
    (Boolean(school?.address) &&
      student.address.trim().toLowerCase() === school.address!.trim().toLowerCase());
  const sessionLabel = config.validTill?.trim() || student.academicYear || school?.academicYear || '';
  const formattedDob = formatReadableCardDate(
    student.dob,
    config.templateId === 'landscape-wave' ? 'long' : 'dmy'
  );

  const classDisplay = [
    config.showClassSection && student.classSection ? student.classSection : null,
    config.showRollNo &&
    student.rollNo &&
    student.rollNo.trim().toLowerCase() !== (student.studentId || '').trim().toLowerCase()
      ? `Roll #${student.rollNo}`
      : null,
  ]
    .filter(Boolean)
    .join(' • ');

  // TEMPLATE 1: MODERN LANDSCAPE WAVE
  if (config.templateId === 'landscape-wave') {
    const waveGradient = `linear-gradient(125deg, ${config.accentColor} 0%, ${config.secondaryColor} 52%, ${config.primaryColor} 100%)`;
    const hasBottomCode = Boolean((config.showBarcode && student.studentId) || config.showQrCode);

    if (side === 'front') {
      return (
        <div
          className={`w-full max-w-[465px] sm:w-[465px] h-[298px] shrink-0 rounded-2xl bg-white border border-slate-200 shadow-xl overflow-hidden flex flex-col justify-between font-sans text-slate-900 relative select-none ${
            printMode ? 'shadow-none border-slate-300' : ''
          }`}
        >
          {/* Curved Top Gradient Header */}
          <div className="relative h-[104px] shrink-0 overflow-hidden" style={{ background: waveGradient }}>
            <div className="relative z-10 px-5 pt-3.5 flex items-center justify-between gap-3 text-white">
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <SchoolLogoBadge
                  logoUrl={school?.logoUrl}
                  schoolName={schoolName}
                  sizeClass="w-11 h-11"
                  roundedClass="rounded-xl"
                  bgClass="bg-white ring-2 ring-white/25"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-black uppercase leading-tight tracking-wider text-white truncate">
                    {schoolName}
                  </p>
                  {school?.tagline && (
                    <p className="text-[7px] uppercase tracking-[0.11em] font-semibold text-white/85 truncate mt-0.5">
                      {school.tagline}
                    </p>
                  )}
                </div>
              </div>

              <div className="text-right shrink-0">
                <h3 className="font-serif font-black text-[17px] leading-[1.05] tracking-wide uppercase text-white drop-shadow-xs max-w-[148px] break-words">
                  {config.cardTitle || 'STUDENT ID CARD'}
                </h3>
                {config.showAcademicYear && sessionLabel && (
                  <span className="inline-block mt-1 px-2 py-0.5 rounded-full bg-white/15 border border-white/25 text-[8px] font-mono font-bold text-white">
                    Session {sessionLabel}
                  </span>
                )}
              </div>
            </div>

            {/* White wave carve placed along the bottom 28px of header */}
            <svg
              viewBox="0 0 465 28"
              preserveAspectRatio="none"
              className="absolute bottom-0 left-0 w-full h-[28px] z-10 pointer-events-none"
            >
              <path
                d="M0,9 C90,32 185,16 285,16 L405,16 C438,16 456,9 465,0 L465,28 L0,28 Z"
                fill="#ffffff"
              />
            </svg>
          </div>

          <div className="relative flex-1 bg-white px-6 py-2 flex items-center justify-center">
            {config.showWavePattern && (
              <svg
                viewBox="0 0 465 160"
                preserveAspectRatio="none"
                className="absolute inset-0 w-full h-full opacity-35 pointer-events-none"
              >
                {[0, 6, 12, 18, 24, 30, 36].map((offset) => (
                  <path
                    key={offset}
                    d={`M-10,${95 + offset * 0.6} C110,${30 + offset} 260,${145 - offset * 0.4} 475,${45 + offset * 0.7}`}
                    fill="none"
                    stroke={config.accentColor}
                    strokeWidth="0.7"
                    strokeOpacity="0.35"
                  />
                ))}
              </svg>
            )}

            <div className="relative z-20 flex items-center justify-center gap-6 max-w-full">
              {/* Left Column */}
              {(config.showPhoto || hasBottomCode) && (
                <div
                  className={`flex flex-col items-center shrink-0 ${
                    config.showBarcode && config.showQrCode ? '-mt-4 w-28' : hasBottomCode ? '-mt-2 w-28' : 'w-28'
                  }`}
                >
                  {config.showPhoto && (
                    <div className="relative group">
                      <div
                        className={`${
                          hasBottomCode ? 'w-[88px] h-[88px]' : 'w-[108px] h-[108px]'
                        } rounded-full overflow-hidden bg-slate-100 shadow-lg flex items-center justify-center`}
                        style={{ border: `4px solid ${config.primaryColor}` }}
                      >
                        {student.photoUrl ? (
                          <img
                            src={student.photoUrl}
                            alt={student.fullName}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="flex flex-col items-center justify-center text-slate-400">
                            <User className={hasBottomCode ? 'w-8 h-8' : 'w-10 h-10'} />
                            <span className="text-[8.5px] font-bold">No Photo</span>
                          </div>
                        )}
                      </div>
                      {onPhotoUpload && (
                        <label className="absolute inset-0 rounded-full bg-slate-950/60 opacity-0 group-hover:opacity-100 flex flex-col items-center justify-center text-white cursor-pointer transition-opacity text-[9px] font-bold gap-0.5">
                          <Camera className="w-4 h-4" />
                          <span>Upload</span>
                          <input type="file" accept="image/*" onChange={onPhotoUpload} className="hidden" />
                        </label>
                      )}
                    </div>
                  )}

                  {config.showBarcode && student.studentId && (
                    <div className="mt-1.5 bg-white/90 px-1.5 py-0.5 rounded">
                      <IdBarcodeSvg
                        value={student.studentId}
                        className="h-5 w-28 text-slate-900"
                      />
                    </div>
                  )}

                  {config.showQrCode && (
                    <div className="mt-1 p-0.5 bg-white rounded border border-slate-200">
                      <IdQrCodeSvg
                        value={`STU:${student.studentId}|${student.fullName}|${schoolName}`}
                        size={32}
                        color={config.secondaryColor}
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Right Column: Dynamic Metadata */}
              {(() => {
                const activeLandscapeCount =
                  2 +
                  ((config.showClassSection || config.showRollNo) && classDisplay ? 1 : 0) +
                  (config.showDob ? 1 : 0) +
                  (config.showBloodGroup ? 1 : 0);
                const lm = getAdaptiveIdCardMetrics(activeLandscapeCount);
                return (
                  <div className={`w-auto min-w-0 max-w-[265px] ${lm.landscapeText} ${lm.landscapeSpace}`}>
                    <div className="grid grid-cols-[78px_10px_minmax(0,1fr)] items-baseline">
                      <span className="font-semibold text-slate-700">Name</span>
                      <span className="text-slate-500 font-bold">:</span>
                      <span className="font-extrabold text-slate-900 truncate">{student.fullName}</span>
                    </div>

                    <div className="grid grid-cols-[78px_10px_minmax(0,1fr)] items-baseline">
                      <span className="font-semibold text-slate-700">Student ID</span>
                      <span className="text-slate-500 font-bold">:</span>
                      <span className="font-mono font-bold text-slate-900 truncate">{student.studentId || '—'}</span>
                    </div>

                    {(config.showClassSection || config.showRollNo) && classDisplay && (
                      <div className="grid grid-cols-[78px_10px_minmax(0,1fr)] items-baseline">
                        <span className="font-semibold text-slate-700">Class</span>
                        <span className="text-slate-500 font-bold">:</span>
                        <span className="font-bold text-slate-800 truncate">{classDisplay}</span>
                      </div>
                    )}

                    {config.showDob && (
                      <div className="grid grid-cols-[78px_10px_minmax(0,1fr)] items-baseline">
                        <span className="font-semibold text-slate-700">D.O.B</span>
                        <span className="text-slate-500 font-bold">:</span>
                        <span className="font-semibold text-slate-800 truncate">{formattedDob}</span>
                      </div>
                    )}

                    {config.showBloodGroup && (
                      <div className="grid grid-cols-[78px_10px_minmax(0,1fr)] items-baseline">
                        <span className="font-semibold text-slate-700">Blood Group</span>
                        <span className="text-slate-500 font-bold">:</span>
                        <span className="font-bold text-rose-600 truncate">{student.bloodGroup || '—'}</span>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          </div>

          <div className="h-3 w-full shrink-0" style={{ background: waveGradient }} />
        </div>
      );
    }

    // BACK SIDE OF LANDSCAPE WAVE STUDENT CARD: Exact same height/width, refined School Header + Emergency Contact + Student Address + Compact Principal Signature
    return (
      <div
        className={`w-full max-w-[465px] sm:w-[465px] h-[298px] shrink-0 rounded-2xl bg-white border border-slate-200 shadow-xl overflow-hidden flex flex-col justify-between font-sans text-slate-900 relative select-none ${
          printMode ? 'shadow-none border-slate-300' : ''
        }`}
      >
        {/* Matching Curved School Header */}
        <div className="relative h-[66px] shrink-0 overflow-hidden" style={{ background: waveGradient }}>
          <div className="relative z-10 px-5 pt-2 flex items-center justify-between gap-3 text-white">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <SchoolLogoBadge
                logoUrl={school?.logoUrl}
                schoolName={schoolName}
                sizeClass="w-8 h-8"
                roundedClass="rounded-lg"
                bgClass="bg-white ring-1 ring-white/25"
              />
              <div className="min-w-0 flex-1">
                <h4 className="font-black text-[11px] uppercase tracking-wider text-white truncate">
                  {schoolName}
                </h4>
                {school?.tagline && (
                  <p className="text-[6px] uppercase tracking-[0.1em] font-semibold text-white/85 truncate mt-0.5">
                    {school.tagline}
                  </p>
                )}
              </div>
            </div>
            {config.showAcademicYear && sessionLabel && (
              <span className="px-2 py-0.5 rounded-full bg-white/15 border border-white/25 text-[8px] font-mono font-bold text-white shrink-0">
                Session {sessionLabel}
              </span>
            )}
          </div>

          <svg
            viewBox="0 0 465 18"
            preserveAspectRatio="none"
            className="absolute bottom-0 left-0 w-full h-[18px] z-10 pointer-events-none"
          >
            <path
              d="M0,12 C125,0 285,18 465,5 L465,18 L0,18 Z"
              fill="#ffffff"
            />
          </svg>
        </div>

        {/* Clean Balanced Backside Body */}
        <div className="relative px-4 py-1.5 flex-1 flex flex-col justify-between gap-1.5 overflow-hidden min-h-0">
          {config.showWavePattern && (
            <svg
              viewBox="0 0 465 160"
              preserveAspectRatio="none"
              className="absolute inset-0 w-full h-full opacity-25 pointer-events-none"
            >
              {[0, 8, 16, 24, 32].map((offset) => (
                <path
                  key={offset}
                  d={`M-10,${90 + offset * 0.5} C140,${30 + offset} 290,${125 - offset * 0.4} 475,${40 + offset * 0.6}`}
                  fill="none"
                  stroke={config.accentColor}
                  strokeWidth="0.7"
                  strokeOpacity="0.35"
                />
              ))}
            </svg>
          )}

          <div className="relative z-10 space-y-1.5">
            {/* Two-column Emergency Contact + Residential Address Row (omit duplicate if address matches school address) */}
            {(() => {
              const showTopAddressCard = Boolean(config.showAddress && !isUsingSchoolAddress);
              if (!config.showEmergencyContact && !showTopAddressCard) return null;
              return (
                <div className="grid grid-cols-12 gap-2 items-stretch">
                  {config.showEmergencyContact && (
                    <div
                      className={`${
                        showTopAddressCard ? 'col-span-5' : 'col-span-12'
                      } p-2 rounded-xl bg-slate-50/95 border border-slate-200/80 flex flex-col justify-center gap-0.5`}
                    >
                      <div className="flex items-center gap-1.5">
                        <div
                          className="w-4 h-4 rounded-md flex items-center justify-center text-white shrink-0"
                          style={{ backgroundColor: config.primaryColor }}
                        >
                          <Phone className="w-2.5 h-2.5" />
                        </div>
                        <span className="text-[7.5px] font-extrabold uppercase tracking-wider text-slate-500">
                          Emergency Contact
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-1.5 pl-0.5">
                        <span className="font-mono font-extrabold text-[11px] text-slate-900 truncate">
                          {student.emergencyContact || school?.phone || '—'}
                        </span>
                        {config.showBloodGroup && student.bloodGroup && (
                          <span className="px-1.5 py-0.5 rounded bg-rose-50 border border-rose-200 text-rose-600 text-[8px] font-black shrink-0">
                            {student.bloodGroup}
                          </span>
                        )}
                      </div>
                    </div>
                  )}

                  {showTopAddressCard && (
                    <div
                      className={`${
                        config.showEmergencyContact ? 'col-span-7' : 'col-span-12'
                      } p-2 rounded-xl bg-slate-50/95 border border-slate-200/80 flex flex-col justify-center gap-0.5 min-w-0`}
                    >
                      <div className="flex items-center gap-1.5">
                        <div
                          className="w-4 h-4 rounded-md flex items-center justify-center text-white shrink-0"
                          style={{ backgroundColor: config.secondaryColor }}
                        >
                          <MapPin className="w-2.5 h-2.5" />
                        </div>
                        <span className="text-[7.5px] font-extrabold uppercase tracking-wider text-slate-500">
                          Residential Address
                        </span>
                      </div>
                      <p className="text-[9px] font-semibold text-slate-800 leading-tight line-clamp-2 pl-0.5">
                        {student.address || '—'}
                      </p>
                    </div>
                  )}
                </div>
              );
            })()}

            {(config.showFatherDetails || config.showMotherDetails) && (
              <div className="px-2.5 py-1 rounded-lg bg-slate-50/80 border border-slate-200/70 grid grid-cols-2 gap-2 text-[8.5px]">
                {config.showFatherDetails && (
                  <div className="truncate">
                    <span className="font-bold text-slate-400 uppercase text-[7px] mr-1">Father:</span>
                    <span className="font-bold text-slate-800">{student.fatherName || '—'}</span>
                    {student.fatherPhone && <span className="font-mono text-slate-600 ml-1">({student.fatherPhone})</span>}
                  </div>
                )}
                {config.showMotherDetails && (
                  <div className="truncate">
                    <span className="font-bold text-slate-400 uppercase text-[7px] mr-1">Mother:</span>
                    <span className="font-bold text-slate-800">{student.motherName || '—'}</span>
                    {student.motherPhone && <span className="font-mono text-slate-600 ml-1">({student.motherPhone})</span>}
                  </div>
                )}
              </div>
            )}

            {config.showTransportOrHostel && (
              <div className="px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200/70 flex items-center justify-between text-[8.5px]">
                <span className="font-semibold text-slate-500">
                  {student.isHosteller ? 'Hostel:' : 'Transport:'}
                </span>
                <span className="font-bold text-slate-900 truncate">
                  {student.isHosteller ? student.hostelText : student.transportText}
                </span>
              </div>
            )}

            {parseInstructionLines(config.instructions).length > 0 && (
              <div className="space-y-0.5 text-[7px] text-slate-500 leading-tight px-0.5">
                {parseInstructionLines(config.instructions).slice(0, 2).map((line, i) => (
                  <p key={i} className="leading-tight truncate">
                    {line}
                  </p>
                ))}
              </div>
            )}
          </div>

          {/* Bottom Row: School Address/Contact + Reduced Principal Signature */}
          <div className="relative z-10 flex items-end justify-between gap-4 pt-1.5 border-t border-slate-200/80 shrink-0">
            <div className="text-[8px] text-slate-600 space-y-0.5 min-w-0">
              <p className="text-[7px] font-extrabold uppercase tracking-wider text-slate-400">
                School Address
              </p>
              <p className="font-bold text-slate-800 leading-tight line-clamp-1">
                {school?.address || ''}
              </p>
              <p className="font-mono text-[7.5px] text-slate-500 leading-tight line-clamp-2">
                {[
                  school?.phone ? `Ph: ${school.phone}` : null,
                  school?.email || null,
                  school?.website || null,
                ]
                  .filter(Boolean)
                  .join(' • ')}
              </p>
            </div>

            {config.showSignature && (
              <CompactSignatureBlock
                signatureImageUrl={config.signatureImageUrl}
                principalName={school?.principalName}
                showPrincipalName={config.showPrincipalName}
                label={config.signatoryLabel || 'Principal Signature'}
                color={config.secondaryColor}
                align="right"
              />
            )}
          </div>
        </div>

        <div className="h-2 w-full shrink-0" style={{ background: waveGradient }} />
      </div>
    );
  }

  // TEMPLATE 2: CLASSIC PORTRAIT (Hexagon Portrait & Wave Card)
  const waveStart = config.primaryColor || '#5b21b6';
  const waveEnd = config.secondaryColor || '#3b0764';
  const waveAccent = config.accentColor || '#f472b6';
  const schoolAddress = school?.address || '';
  const hexClip = 'polygon(25% 0%, 75% 0%, 100% 50%, 75% 100%, 25% 100%, 0% 50%)';

  const studentFrontRows = [
    config.showRollNo &&
    student.rollNo &&
    student.rollNo.trim().toLowerCase() !== (student.studentId || '').trim().toLowerCase()
      ? {
          label: 'ROLL NO',
          value: student.rollNo,
          mono: true,
        }
      : null,
    {
      label: 'STUDENT ID',
      value: student.studentId || '—',
      mono: true,
    },
    config.showClassSection && student.classSection
      ? {
          label: 'CLASS',
          value: student.classSection,
        }
      : null,
    config.showAcademicYear && sessionLabel
      ? {
          label: 'SESSION',
          value: sessionLabel,
          mono: true,
        }
      : null,
    config.showDob
      ? {
          label: 'D.O.B',
          value: formattedDob,
        }
      : null,
    config.showBloodGroup
      ? {
          label: 'BLOOD GROUP',
          value: student.bloodGroup || '—',
          isBlood: true,
        }
      : null,
  ].filter(Boolean) as Array<{
    label: string;
    value: string;
    mono?: boolean;
    isBlood?: boolean;
  }>;

  if (side === 'front') {
    return (
      <div
        className={`w-full max-w-[310px] sm:w-[310px] h-[495px] shrink-0 rounded-2xl bg-white border border-slate-200 shadow-xl overflow-hidden flex flex-col justify-between font-sans text-slate-900 select-none ${
          printMode ? 'shadow-none border-slate-300' : ''
        }`}
      >
        <div>
          {/* Top Wave Header with Lanyard Slot & Centered School Crest */}
          <div className="relative h-[138px] w-full overflow-hidden">
            <svg viewBox="0 0 310 138" preserveAspectRatio="none" className="absolute inset-0 w-full h-full">
              <defs>
                <linearGradient id={`${waveGradId}-front`} x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor={waveStart} />
                  <stop offset="100%" stopColor={waveEnd} />
                </linearGradient>
              </defs>
              <path
                d="M0,112 C75,88 125,112 185,124 C235,134 275,126 310,112 L310,138 L0,138 Z"
                fill="#ffffff"
              />
              <path
                d="M0,106 C75,82 125,106 185,118 C235,128 275,120 310,106 L310,113 C275,127 235,135 185,125 C125,113 75,89 0,113 Z"
                fill={waveAccent}
              />
              <path
                d="M0,0 L310,0 L310,106 C275,120 235,128 185,118 C125,106 75,82 0,106 Z"
                fill={`url(#${waveGradId}-front)`}
              />
            </svg>

            <div className="relative z-10 flex flex-col items-center pt-2.5 px-4 text-white">
              <div className="w-11 h-2 rounded-full bg-white/95 shadow-inner mb-3" />
              <div className="flex items-center justify-center gap-2.5 max-w-full">
                <SchoolLogoBadge
                  logoUrl={school?.logoUrl}
                  schoolName={schoolName}
                  sizeClass="w-9 h-9"
                  roundedClass="rounded-xl"
                  bgClass="bg-white/95 ring-1 ring-white/30"
                />
                <div className="min-w-0 text-left">
                  <h4 className="font-black text-[12.5px] uppercase tracking-wider leading-tight text-white line-clamp-1 max-w-[195px]">
                    {schoolName}
                  </h4>
                  {school?.tagline && (
                    <p className="text-[6.5px] uppercase tracking-[0.1em] text-white/85 font-semibold truncate max-w-[195px] mt-0.5">
                      {school.tagline}
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Overlapping Hexagon Photo Frame */}
          {config.showPhoto && (
            <div className="relative z-20 -mt-[56px] flex justify-center">
              <div
                className="relative group flex items-center justify-center shadow-md"
                style={{
                  width: 122,
                  height: 106,
                  clipPath: hexClip,
                  backgroundColor: waveAccent,
                  padding: 3,
                }}
              >
                <div
                  className="w-full h-full flex items-center justify-center"
                  style={{
                    clipPath: hexClip,
                    backgroundColor: '#ffffff',
                    padding: 3,
                  }}
                >
                  <div
                    className="w-full h-full overflow-hidden bg-slate-100 flex items-center justify-center"
                    style={{ clipPath: hexClip }}
                  >
                    {student.photoUrl ? (
                      <img src={student.photoUrl} alt={student.fullName} className="w-full h-full object-cover" />
                    ) : (
                      <div className="flex flex-col items-center justify-center text-slate-400">
                        <User className="w-9 h-9 mb-0.5" />
                        <span className="text-[8.5px] font-bold">No Photo</span>
                      </div>
                    )}
                  </div>
                </div>

                {onPhotoUpload && (
                  <label
                    className="absolute inset-0 bg-slate-950/60 opacity-0 group-hover:opacity-100 flex flex-col items-center justify-center text-white cursor-pointer transition-opacity text-[9px] font-bold gap-1"
                    style={{ clipPath: hexClip }}
                  >
                    <Camera className="w-4 h-4" />
                    <span>Change</span>
                    <input type="file" accept="image/*" onChange={onPhotoUpload} className="hidden" />
                  </label>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Auto-spaced Name + Dynamic Info Rows */}
        {(() => {
          const sfMetrics = getAdaptiveIdCardMetrics(studentFrontRows.length);
          return (
            <div className="flex-1 flex flex-col justify-evenly px-4 py-1.5 min-h-0">
              <div className="text-center">
                <h3
                  className="font-extrabold text-[17px] uppercase tracking-wider leading-tight truncate"
                  style={{ color: waveEnd }}
                >
                  {student.fullName}
                </h3>
                <p
                  className="text-[9.5px] font-extrabold uppercase tracking-[0.22em] mt-0.5"
                  style={{ color: waveAccent }}
                >
                  STUDENT
                </p>
                <div
                  className="w-10 h-[2.5px] rounded-full mx-auto mt-1.5"
                  style={{ backgroundColor: waveAccent }}
                />
              </div>

              {studentFrontRows.length > 0 && (
                <div className={`mx-auto w-fit max-w-[274px] grid grid-cols-[auto_14px_minmax(0,auto)] items-center ${sfMetrics.gridGap} ${sfMetrics.portraitText}`}>
                  {studentFrontRows.map((row) => (
                    <React.Fragment key={row.label}>
                      <span className="font-extrabold uppercase tracking-wider text-slate-800 text-center whitespace-nowrap">
                        {row.label}
                      </span>
                      <span className="font-bold text-slate-400 text-center">:</span>
                      <span
                        className={`font-semibold text-slate-700 text-center flex items-center justify-center gap-1 min-w-0 ${
                          row.isBlood ? 'text-rose-600 font-bold' : row.mono ? 'font-mono' : ''
                        }`}
                      >
                        {row.isBlood && <Heart className="w-2.5 h-2.5 fill-rose-500 text-rose-500 shrink-0" />}
                        <span className="truncate max-w-[165px]">{row.value}</span>
                      </span>
                    </React.Fragment>
                  ))}
                </div>
              )}
            </div>
          );
        })()}

        {/* Bottom Optional Barcode & Curved Footer Banner */}
        <div className="relative pt-1">
          {config.showBarcode && student.studentId && (
            <div className="px-4 pb-1 flex justify-center">
              <IdBarcodeSvg value={student.studentId} className="h-4 w-24 text-slate-800" />
            </div>
          )}

          <div className="relative h-[50px] w-full overflow-hidden flex items-end justify-center pb-2.5">
            <svg viewBox="0 0 310 50" preserveAspectRatio="none" className="absolute inset-0 w-full h-full">
              <path
                d="M0,12 C70,0 140,18 215,18 C255,18 285,12 310,6 L310,50 L0,50 Z"
                fill={waveAccent}
              />
              <path
                d="M0,18 C70,6 140,24 215,24 C255,24 285,18 310,12 L310,50 L0,50 Z"
                fill={`url(#${waveGradId}-front)`}
              />
            </svg>
            <span className="relative z-10 text-[10.5px] font-extrabold uppercase tracking-[0.18em] text-white truncate max-w-[260px]">
              {config.cardTitle || 'STUDENT ID CARD'}
            </span>
          </div>
        </div>
      </div>
    );
  }

  // CLASSIC PORTRAIT BACK SIDE (Matching Hexagon & Wave Sample)
  const instructionLines = parseInstructionLines(config.instructions);
  const termsLines =
    instructionLines.length > 0
      ? instructionLines
      : [
          'This card is the property of the school and must be carried at all times while on campus.',
          'If lost or found, please return immediately to the school office.',
        ];

  const studentBackRows = [
    config.showEmergencyContact
      ? {
          label: 'EMERGENCY CONTACT',
          value: student.emergencyContact || school?.phone || '—',
          mono: true,
        }
      : null,
    config.showFatherDetails
      ? {
          label: 'FATHER',
          value: student.fatherName || '—',
          subValue: student.fatherPhone || '',
        }
      : null,
    config.showMotherDetails
      ? {
          label: 'MOTHER',
          value: student.motherName || '—',
          subValue: student.motherPhone || '',
        }
      : null,
    config.showTransportOrHostel
      ? {
          label: student.isHosteller ? 'HOSTEL' : 'TRANSPORT',
          value: student.isHosteller ? student.hostelText || '—' : student.transportText || '—',
          wrap: true,
        }
      : null,
    config.showAddress && (student.address || school?.address)
      ? {
          label: isUsingSchoolAddress ? 'SCHOOL ADDRESS' : 'ADDRESS',
          value: student.address || school?.address || '',
          wrap: true,
        }
      : null,
  ].filter(Boolean) as Array<{
    label: string;
    value: string;
    subValue?: string;
    mono?: boolean;
    wrap?: boolean;
  }>;

  const backFooterText =
    school?.website ||
    school?.email ||
    (school?.phone ? `Ph: ${school.phone}` : schoolName);

  return (
    <div
      className={`w-full max-w-[310px] sm:w-[310px] h-[495px] shrink-0 rounded-2xl bg-white border border-slate-200 shadow-xl overflow-hidden flex flex-col justify-between font-sans text-slate-900 select-none ${
        printMode ? 'shadow-none border-slate-300' : ''
      }`}
    >
      <div>
        {/* Matching Top Wave Header */}
        <div className="relative h-[100px] w-full overflow-hidden">
          <svg viewBox="0 0 310 110" preserveAspectRatio="none" className="absolute inset-0 w-full h-full">
            <defs>
              <linearGradient id={`${waveGradId}-back`} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor={waveStart} />
                <stop offset="100%" stopColor={waveEnd} />
              </linearGradient>
            </defs>
            <path
              d="M0,90 C75,68 125,88 185,98 C235,106 275,98 310,86 L310,110 L0,110 Z"
              fill="#ffffff"
            />
            <path
              d="M0,84 C75,62 125,82 185,92 C235,100 275,92 310,80 L310,87 C275,99 235,107 185,99 C125,89 75,69 0,91 Z"
              fill={waveAccent}
            />
            <path
              d="M0,0 L310,0 L310,80 C275,92 235,100 185,92 C125,82 75,62 0,84 Z"
              fill={`url(#${waveGradId}-back)`}
            />
          </svg>

          <div className="relative z-10 flex flex-col items-center pt-2 px-4 text-white">
            <div className="w-11 h-2 rounded-full bg-white/95 shadow-inner mb-2" />
            <div className="flex items-center justify-center gap-2.5 max-w-full">
              <SchoolLogoBadge
                logoUrl={school?.logoUrl}
                schoolName={schoolName}
                sizeClass="w-8 h-8"
                roundedClass="rounded-lg"
                bgClass="bg-white/95 ring-1 ring-white/30"
              />
              <div className="min-w-0 text-left">
                <h4 className="font-black text-[11.5px] uppercase tracking-wider leading-tight text-white line-clamp-1 max-w-[195px]">
                  {schoolName}
                </h4>
                {school?.tagline && (
                  <p className="text-[6px] uppercase tracking-[0.1em] text-white/85 font-semibold truncate max-w-[195px] mt-0.5">
                    {school.tagline}
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Centered Label : Value Details (above Terms & Conditions) */}
      {studentBackRows.length > 0 && (() => {
        const sbMetrics = getAdaptiveIdCardMetrics(studentBackRows.length);
        return (
          <div className="flex-1 flex flex-col justify-evenly px-3.5 py-1.5 min-h-0">
            <div className={`mx-auto w-fit max-w-[276px] grid grid-cols-[auto_14px_minmax(0,auto)] items-center ${sbMetrics.gridGap} ${sbMetrics.portraitText}`}>
              {studentBackRows.map((row) => (
                <React.Fragment key={row.label}>
                  <span className="font-extrabold uppercase tracking-wide text-slate-800 text-center leading-tight">
                    {row.label}
                  </span>
                  <span className="font-bold text-slate-400 text-center">:</span>
                  <div className="text-center min-w-0 max-w-[160px]">
                    <span
                      className={`font-semibold text-slate-700 block ${
                        row.wrap ? 'leading-snug line-clamp-2 text-[8.5px]' : 'leading-tight break-words'
                      } ${row.mono ? 'font-mono font-bold' : ''}`}
                    >
                      {row.value}
                    </span>
                    {row.subValue && (
                      <span className="block font-mono font-medium text-[8px] text-slate-500 leading-tight mt-0.5">
                        {row.subValue}
                      </span>
                    )}
                  </div>
                </React.Fragment>
              ))}
            </div>
          </div>
        );
      })()}

      <div className="shrink-0">
        {/* Terms & Conditions (bottom section above signature/footer) */}
        <div className="px-4 pb-2 text-center">
          <h3
            className="font-extrabold text-[10.5px] uppercase tracking-[0.14em]"
            style={{ color: waveEnd }}
          >
            TERMS &amp; CONDITIONS
          </h3>
          <div
            className="w-9 h-[2.5px] rounded-full mx-auto mt-0.5"
            style={{ backgroundColor: waveAccent }}
          />
          <div className="mt-1 space-y-0.5 text-[7.5px] text-slate-500 leading-snug max-w-[255px] mx-auto">
            {termsLines.slice(0, 3).map((line, i) => (
              <p key={i}>{line}</p>
            ))}
          </div>
        </div>

        {/* QR Code + Authorized Signature Row */}
        {(config.showQrCode || config.showSignature) && (
          <div className="px-6 pb-1.5 flex items-end justify-between gap-3">
            {config.showQrCode ? (
              <div className="p-1 bg-white rounded-md border border-slate-200/80 shadow-2xs shrink-0">
                <IdQrCodeSvg
                  value={`STU:${student.studentId}|${student.fullName}|${schoolName}`}
                  size={50}
                  color={waveEnd}
                />
              </div>
            ) : (
              <div />
            )}
            {config.showSignature && (
              <CompactSignatureBlock
                signatureImageUrl={config.signatureImageUrl}
                principalName={school?.principalName}
                showPrincipalName={config.showPrincipalName}
                label={config.signatoryLabel || 'AUTHORIZED SIGNATURE'}
                color={waveStart}
                align="center"
              />
            )}
          </div>
        )}

        {/* Return Address Line (avoid duplicating School Address if already listed above) */}
        {(schoolAddress || school?.phone) && (
          <p className="px-4 pb-1 text-[7px] text-slate-500 text-center leading-tight line-clamp-2">
            {config.showAddress && isUsingSchoolAddress
              ? `If found, please return to the school office${school?.phone ? ` • Ph: ${school.phone}` : ''}`
              : `If found, please return to: ${[schoolAddress, school?.phone ? `Ph: ${school.phone}` : null].filter(Boolean).join(' • ')}`}
          </p>
        )}

        {/* Bottom Wave Footer */}
        <div className="relative h-[42px] w-full overflow-hidden flex items-end justify-center pb-1.5">
          <svg viewBox="0 0 310 46" preserveAspectRatio="none" className="absolute inset-0 w-full h-full">
            <path
              d="M0,10 C70,0 140,16 215,16 C255,16 285,10 310,5 L310,46 L0,46 Z"
              fill={waveAccent}
            />
            <path
              d="M0,16 C70,5 140,22 215,22 C255,22 285,16 310,11 L310,46 L0,46 Z"
              fill={`url(#${waveGradId}-back)`}
            />
          </svg>
          <span
            className="relative z-10 text-[9.5px] font-bold tracking-wide text-white truncate max-w-[260px]"
            style={{ background: 'transparent' }}
          >
            {backFooterText}
          </span>
        </div>
      </div>
    </div>
  );
};

interface StaffIdCardRendererProps {
  staff: NormalizedStaffCardData;
  school: IdCardSchoolData;
  config: StaffIdCardConfig;
  side: 'front' | 'back';
  printMode?: boolean;
}

export const StaffIdCardRenderer: React.FC<StaffIdCardRendererProps> = ({
  staff,
  school,
  config,
  side,
  printMode = false,
}) => {
  const schoolName = school?.name || '';
  const schoolAddress = school?.address || '';
  const joiningFormatted = formatReadableCardDate(staff.joiningDate, 'long');
  const noteResolved = (config.noteTemplate || '').replace(/\{\{schoolName\}\}/gi, schoolName);
  const staffTermLines = parseInstructionLines(noteResolved);
  const staffBackFooterText =
    school?.website ||
    school?.email ||
    (school?.phone ? `Ph: ${school.phone}` : schoolName);

  const renderStaffBackBodyAndFooter = (accentHex: string, footerStyle: React.CSSProperties, footerHeightClass: string) => (
    <>
      <div className="flex-1 flex flex-col justify-evenly items-center px-6 py-3 text-center min-h-0">
        {(schoolAddress || school?.phone) && (
          <div className="w-full max-w-[255px]">
            <h4
              className="font-extrabold text-[10.5px] uppercase tracking-[0.14em]"
              style={{ color: config.primaryColor }}
            >
              {config.addressHeaderLabel || 'SCHOOL ADDRESS'}
            </h4>
            <div
              className="w-9 h-[2.5px] rounded-full mx-auto mt-1"
              style={{ backgroundColor: accentHex }}
            />
            <div className="mt-2 space-y-0.5 text-[8.5px] text-slate-600 leading-relaxed font-medium">
              {schoolAddress && <p>{schoolAddress}</p>}
              {school?.phone && <p className="font-mono font-semibold text-slate-700">Ph: {school.phone}</p>}
            </div>
          </div>
        )}

        {staffTermLines.length > 0 && (
          <div className="w-full max-w-[255px]">
            <h4
              className="font-extrabold text-[10.5px] uppercase tracking-[0.14em]"
              style={{ color: config.primaryColor }}
            >
              TERMS &amp; CONDITIONS
            </h4>
            <div
              className="w-9 h-[2.5px] rounded-full mx-auto mt-1"
              style={{ backgroundColor: accentHex }}
            />
            <div className="mt-2 space-y-1 text-[8px] text-slate-500 leading-relaxed">
              {staffTermLines.slice(0, 3).map((line, i) => (
                <p key={i}>{line}</p>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="shrink-0">
        {config.showSignature && (
          <div className="px-6 pb-3 flex justify-center">
            <CompactSignatureBlock
              signatureImageUrl={config.signatureImageUrl}
              principalName={school?.principalName}
              showPrincipalName={config.showPrincipalName}
              label={config.signatoryLabel || 'Principal Signature'}
              color={config.primaryColor}
              align="center"
            />
          </div>
        )}

        <div
          className={`${footerHeightClass} w-full border-t-[3px] flex items-center justify-center px-4 text-white`}
          style={footerStyle}
        >
          <span className="text-[9.5px] font-bold tracking-wide truncate max-w-[260px]">
            {staffBackFooterText}
          </span>
        </div>
      </div>
    </>
  );

  const renderStaffBrandHeader = (taglineFallback?: string) => (
    <div className="relative z-10 px-4 flex items-center justify-center gap-3 max-w-full">
      <SchoolLogoBadge
        logoUrl={school?.logoUrl}
        schoolName={schoolName}
        sizeClass="w-11 h-11"
        roundedClass="rounded-xl"
        bgClass="bg-white/95 ring-1 ring-white/30"
      />
      <div className="min-w-0 text-left">
        <h4 className="font-black text-[13.5px] uppercase tracking-wider leading-tight text-white line-clamp-1 max-w-[212px]">
          {schoolName}
        </h4>
        {(school?.tagline || taglineFallback) && (
          <p className="text-[6px] uppercase tracking-[0.09em] font-semibold text-white/85 truncate max-w-[212px] mt-0.5">
            {school?.tagline || taglineFallback}
          </p>
        )}
      </div>
    </div>
  );

  if (config.templateId === 'corporate-wave') {
    const tableRowStyle = { backgroundColor: config.tableTintColor || '#eaf4fd' };

    if (side === 'front') {
      const frontRows = [
        config.showDepartment ? { label: 'Department:', value: staff.department || '—' } : null,
        config.showEmployeeId ? { label: 'Employee ID:', value: staff.employeeId || '—', mono: true } : null,
        config.showJoiningDate ? { label: 'Date of Joining:', value: joiningFormatted } : null,
        config.showPhone ? { label: 'Contact:', value: staff.phone || '—', mono: true } : null,
        config.showEmail ? { label: 'Email:', value: staff.email || '—' } : null,
      ].filter(Boolean) as Array<{ label: string; value: string; mono?: boolean }>;
      const corpMetrics = getAdaptiveIdCardMetrics(frontRows.length);

      return (
        <div
          className={`w-full max-w-[310px] sm:w-[310px] h-[495px] shrink-0 rounded-3xl bg-white border border-slate-200 shadow-xl overflow-hidden flex flex-col justify-between font-sans text-slate-900 select-none ${
            printMode ? 'shadow-none border-slate-300' : ''
          }`}
        >
          <div>
            <div className="relative h-[144px] w-full overflow-hidden">
              <svg viewBox="0 0 310 155" preserveAspectRatio="none" className="absolute inset-0 w-full h-full">
                <path
                  d="M0,70 C55,115 95,120 155,75 C215,125 265,120 310,60 L310,155 L0,155 Z"
                  fill="#ffffff"
                />
                <path
                  d="M0,78 C45,116 86,120 155,98 C220,124 268,118 310,72 L310,0 L0,0 Z"
                  fill={config.secondaryColor}
                />
                <path
                  d="M0,0 L310,0 L310,56 L175,96 C160,100 150,100 135,96 L0,56 Z"
                  fill={config.primaryColor}
                />
              </svg>

              <div className="pt-2.5">{renderStaffBrandHeader()}</div>
            </div>

            {config.showPhoto && (
              <div className="relative z-20 -mt-[56px] flex justify-center">
                <div className="w-[104px] h-[104px] rounded-full overflow-hidden bg-slate-100 border-[4px] border-white shadow-lg flex items-center justify-center">
                  {staff.photoUrl ? (
                    <img src={staff.photoUrl} alt={staff.fullName} className="w-full h-full object-cover" />
                  ) : (
                    <div className="flex flex-col items-center justify-center text-slate-400">
                      <User className="w-9 h-9 mb-0.5" />
                      <span className="text-[9px] font-bold">No Photo</span>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="flex-1 flex flex-col justify-evenly px-4 py-1.5 min-h-0">
            <div className="text-center">
              <h3
                className="font-serif font-extrabold text-[17.5px] uppercase tracking-tight leading-snug"
                style={{ color: config.primaryColor }}
              >
                {staff.fullName}
              </h3>

              {config.showDesignation && (
                <div className="mt-1 flex justify-center">
                  <span
                    className="inline-block px-4 py-0.5 rounded-md text-[10.5px] font-bold text-white shadow-xs"
                    style={{ backgroundColor: config.secondaryColor }}
                  >
                    {staff.designation || '—'}
                  </span>
                </div>
              )}
            </div>

            {frontRows.length > 0 && (
              <div className="rounded-xl overflow-hidden border border-white/80 divide-y divide-white">
                {frontRows.map((row) => (
                  <div
                    key={row.label}
                    className={`grid grid-cols-2 items-center text-center px-2.5 ${corpMetrics.tableRowPad} ${corpMetrics.tableText} gap-1`}
                    style={tableRowStyle}
                  >
                    <span className="font-bold text-slate-900 text-center">{row.label}</span>
                    <span
                      className={`font-medium text-slate-800 text-center break-all leading-tight ${
                        row.mono ? 'font-mono' : ''
                      }`}
                    >
                      {row.value}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="shrink-0">
            {(config.showQrCode || (config.showBarcode && staff.employeeId)) && (
              <div className="px-4 pb-1.5 flex items-end justify-between gap-2">
                {config.showQrCode ? (
                  <div className="p-1 bg-white rounded-md shadow-xs border border-slate-100">
                    <IdQrCodeSvg value={qrPayload} size={40} color={config.primaryColor} />
                  </div>
                ) : (
                  <div />
                )}
                {config.showBarcode && staff.employeeId && (
                  <div className="bg-white/90 px-1.5 py-0.5 rounded">
                    <IdBarcodeSvg value={staff.employeeId} className="h-5 w-24 text-slate-900" />
                  </div>
                )}
              </div>
            )}

            <div
              className="h-[34px] w-full border-t-[3px] flex items-center justify-center px-4 text-white"
              style={{ backgroundColor: config.primaryColor, borderTopColor: config.secondaryColor }}
            >
              <span className="text-[10.5px] font-extrabold uppercase tracking-[0.18em] truncate">
                {config.cardTitle || 'STAFF ID CARD'}
              </span>
            </div>
          </div>
        </div>
      );
    }

  const qrPayload = `EMP:${staff.employeeId}|${staff.fullName}|${staff.department}|${schoolName}`;

    return (
      <div
        className={`w-full max-w-[310px] sm:w-[310px] h-[495px] shrink-0 rounded-3xl bg-white border border-slate-200 shadow-xl overflow-hidden flex flex-col justify-between font-sans text-slate-900 select-none ${
          printMode ? 'shadow-none border-slate-300' : ''
        }`}
      >
        <div>
          <div className="relative h-[108px] w-full overflow-hidden">
            <svg viewBox="0 0 310 124" preserveAspectRatio="none" className="absolute inset-0 w-full h-full">
              <path
                d="M0,78 C55,116 96,118 155,94 C220,120 268,114 310,68 L310,0 L0,0 Z"
                fill={config.secondaryColor}
              />
              <path
                d="M0,0 L310,0 L310,56 L175,96 C160,100 150,100 135,96 L0,56 Z"
                fill={config.primaryColor}
              />
            </svg>

            <div className="pt-3">{renderStaffBrandHeader()}</div>
          </div>
        </div>

        {renderStaffBackBodyAndFooter(
          config.secondaryColor,
          { backgroundColor: config.primaryColor, borderTopColor: config.secondaryColor },
          'h-[34px]'
        )}
      </div>
    );
  }

  // STAFF CLASSIC PORTRAIT TEMPLATE (Clean Straight Banner & Circular Photo Sample)
  const classicBannerBg = `linear-gradient(135deg, ${config.primaryColor} 0%, color-mix(in srgb, ${config.primaryColor} 78%, ${config.secondaryColor}) 100%)`;
  const classicAccent = config.secondaryColor || '#0284c7';

  const classicFrontRows = [
    config.showEmployeeId
      ? { label: 'Employee ID:', value: staff.employeeId || '—', mono: true }
      : null,
    config.showDepartment
      ? { label: 'Department:', value: staff.department || '—' }
      : null,
    config.showJoiningDate
      ? { label: 'Joining Date:', value: joiningFormatted }
      : null,
    config.showPhone
      ? { label: 'Contact:', value: staff.phone || '—', mono: true }
      : null,
    config.showEmail
      ? { label: 'Email:', value: staff.email || '—', breakAll: true }
      : null,
  ].filter(Boolean) as Array<{
    label: string;
    value: string;
    mono?: boolean;
    breakAll?: boolean;
  }>;

  if (side === 'front') {
    return (
      <div
        className={`w-full max-w-[310px] sm:w-[310px] h-[495px] shrink-0 rounded-2xl bg-white border border-slate-200 shadow-xl overflow-hidden flex flex-col justify-between font-sans text-slate-900 select-none ${
          printMode ? 'shadow-none border-slate-300' : ''
        }`}
      >
        <div>
          {/* Straight Top Header with Decorative Circles & Accent Line */}
          <div
            className="relative h-[116px] w-full overflow-hidden border-b-[3px] flex items-start justify-center pt-3.5 text-white"
            style={{ background: classicBannerBg, borderBottomColor: classicAccent }}
          >
            <div className="absolute -top-6 -right-6 w-24 h-24 rounded-full bg-white/10 pointer-events-none" />
            <div className="absolute -bottom-8 -left-6 w-24 h-24 rounded-full bg-white/10 pointer-events-none" />

            {renderStaffBrandHeader('Staff Credential')}
          </div>

          {/* Overlapping Circular Photo */}
          {config.showPhoto && (
            <div className="relative z-20 -mt-[40px] flex justify-center">
              <div
                className="w-[104px] h-[104px] rounded-full p-[3px] bg-white shadow-md flex items-center justify-center"
                style={{ boxShadow: `0 0 0 2.5px ${classicAccent}` }}
              >
                <div className="w-full h-full rounded-full overflow-hidden bg-slate-100 flex items-center justify-center">
                  {staff.photoUrl ? (
                    <img src={staff.photoUrl} alt={staff.fullName} className="w-full h-full object-cover" />
                  ) : (
                    <div className="flex flex-col items-center justify-center text-slate-400">
                      <User className="w-9 h-9 mb-0.5" />
                      <span className="text-[8.5px] font-bold">No Photo</span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Auto-spaced Name, Designation & Staff Information Rows */}
        {(() => {
          const cfMetrics = getAdaptiveIdCardMetrics(classicFrontRows.length);
          return (
            <div className="flex-1 flex flex-col justify-evenly px-4 py-1.5 min-h-0">
              <div className="text-center">
                <h3
                  className="font-extrabold text-[17px] uppercase tracking-wider leading-tight truncate"
                  style={{ color: config.primaryColor }}
                >
                  {staff.fullName}
                </h3>
                {config.showDesignation && (
                  <p
                    className="text-[9.5px] font-extrabold uppercase tracking-[0.18em] mt-0.5 truncate"
                    style={{ color: classicAccent }}
                  >
                    {staff.designation}
                  </p>
                )}
                <div
                  className="w-10 h-[2.5px] rounded-full mx-auto mt-1.5"
                  style={{ backgroundColor: classicAccent }}
                />
              </div>

              {classicFrontRows.length > 0 && (
                <div className={`mx-auto w-fit max-w-[274px] grid grid-cols-[auto_14px_minmax(0,auto)] items-center ${cfMetrics.gridGap} ${cfMetrics.portraitText}`}>
                  {classicFrontRows.map((row) => (
                    <React.Fragment key={row.label}>
                      <span className="font-bold text-slate-800 text-center leading-tight whitespace-nowrap">
                        {row.label.replace(/:$/, '')}
                      </span>
                      <span className="font-bold text-slate-400 text-center">:</span>
                      <span
                        className={`font-semibold text-slate-700 text-center leading-tight max-w-[165px] ${
                          row.breakAll ? 'break-all' : 'truncate'
                        } ${row.mono ? 'font-mono font-bold' : ''}`}
                      >
                        {row.value}
                      </span>
                    </React.Fragment>
                  ))}
                </div>
              )}
            </div>
          );
        })()}

        <div className="shrink-0">
          {config.showBarcode && staff.employeeId && (
            <div className="px-4 pb-1.5 flex justify-center">
              <IdBarcodeSvg value={staff.employeeId} className="h-4 w-24 text-slate-800" />
            </div>
          )}

          {/* Straight Bottom Footer Banner */}
          <div
            className="h-[42px] w-full border-t-[3px] flex items-center justify-center px-4 text-white"
            style={{ background: classicBannerBg, borderTopColor: classicAccent }}
          >
            <span className="text-[10.5px] font-extrabold uppercase tracking-[0.18em] truncate">
              {config.cardTitle || 'STAFF ID CARD'}
            </span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`w-full max-w-[310px] sm:w-[310px] h-[495px] shrink-0 rounded-2xl bg-white border border-slate-200 shadow-xl overflow-hidden flex flex-col justify-between font-sans text-slate-900 select-none ${
        printMode ? 'shadow-none border-slate-300' : ''
      }`}
    >
      <div>
        {/* Matching Straight Top Header */}
        <div
          className="relative h-[94px] w-full overflow-hidden border-b-[3px] flex items-center justify-center text-white"
          style={{ background: classicBannerBg, borderBottomColor: classicAccent }}
        >
          <div className="absolute -top-6 -right-6 w-24 h-24 rounded-full bg-white/10 pointer-events-none" />
          <div className="absolute -bottom-8 -left-6 w-24 h-24 rounded-full bg-white/10 pointer-events-none" />

          {renderStaffBrandHeader('Staff Credential')}
        </div>
      </div>

      {renderStaffBackBodyAndFooter(
        classicAccent,
        { background: classicBannerBg, borderTopColor: classicAccent },
        'h-[42px]'
      )}
    </div>
  );
};
