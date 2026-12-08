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
    fullName: `${liveStudent?.firstName || ''} ${liveStudent?.lastName || ''}`.trim() || liveStudent?.name || 'Student',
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
      'Staff Member',
    employeeId: String(
      staff?.empId || staff?.employeeId || staff?.teacherCode || staff?.employeeCode || staff?.id || ''
    ),
    designation: staff?.designation || staff?.role || 'Staff Member',
    department: staff?.department || 'General',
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
      <img
        src={resolved}
        alt={schoolName || 'School Logo'}
        className={`${sizeClass} ${roundedClass} ${bgClass} object-contain p-0.5 shadow-sm shrink-0`}
      />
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
  const schoolName = school?.name || 'School Name';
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
          {/* Curved Top Gradient Header with generous top space so circular photo never overlaps school name/campus */}
          <div className="relative h-[116px] shrink-0 overflow-hidden" style={{ background: waveGradient }}>
            <div className="relative z-10 px-5 pt-3 flex items-start justify-between gap-3 text-white">
              <div className="flex items-center gap-2.5 min-w-0 max-w-[54%]">
                <SchoolLogoBadge
                  logoUrl={school?.logoUrl}
                  schoolName={schoolName}
                  sizeClass="w-9 h-9"
                  roundedClass="rounded-xl"
                  bgClass="bg-white/95"
                />
                <div className="min-w-0">
                  <p className="text-[11px] font-extrabold leading-tight tracking-tight text-white truncate">
                    {schoolName}
                  </p>
                  {student.branch && (
                    <p className="text-[8.5px] font-medium text-white/85 truncate mt-0.5">
                      {student.branch} Campus
                    </p>
                  )}
                </div>
              </div>

              <div className="text-right shrink-0">
                <h3 className="font-serif font-black text-lg sm:text-[20px] leading-[1.05] tracking-wide uppercase text-white drop-shadow-xs max-w-[185px] break-words">
                  {config.cardTitle || 'STUDENT ID CARD'}
                </h3>
                {config.showAcademicYear && sessionLabel && (
                  <span className="inline-block mt-1 px-2 py-0.5 rounded-full bg-white/15 border border-white/25 text-[8px] font-mono font-bold text-white">
                    Session {sessionLabel}
                  </span>
                )}
              </div>
            </div>

            {/* White wave carve placed along the bottom 34px of header */}
            <svg
              viewBox="0 0 465 34"
              preserveAspectRatio="none"
              className="absolute bottom-0 left-0 w-full h-[34px] z-10 pointer-events-none"
            >
              <path
                d="M0,11 C90,38 185,20 285,20 L405,20 C438,20 456,11 465,0 L465,34 L0,34 Z"
                fill="#ffffff"
              />
            </svg>
          </div>

          <div className="relative flex-1 bg-white px-5 pt-0 pb-2.5 flex items-center">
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

            <div className={`relative z-20 flex ${hasBottomCode ? 'items-start' : 'items-center'} gap-4 w-full`}>
              {/* Left Column */}
              {(config.showPhoto || hasBottomCode) && (
                <div
                  className={`flex flex-col items-center shrink-0 ${
                    hasBottomCode ? '-mt-10 w-32' : 'mt-0 w-28'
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
              <div className="flex-1 w-full text-[11px] space-y-1 min-w-0">
                <div className="grid grid-cols-[78px_10px_1fr] items-baseline">
                  <span className="font-semibold text-slate-700">Name</span>
                  <span className="text-slate-500 font-bold">:</span>
                  <span className="font-extrabold text-slate-900 truncate">{student.fullName}</span>
                </div>

                <div className="grid grid-cols-[78px_10px_1fr] items-baseline">
                  <span className="font-semibold text-slate-700">Student ID</span>
                  <span className="text-slate-500 font-bold">:</span>
                  <span className="font-mono font-bold text-slate-900">{student.studentId || '—'}</span>
                </div>

                {(config.showClassSection || config.showRollNo) && classDisplay && (
                  <div className="grid grid-cols-[78px_10px_1fr] items-baseline">
                    <span className="font-semibold text-slate-700">Class</span>
                    <span className="text-slate-500 font-bold">:</span>
                    <span className="font-bold text-slate-800">{classDisplay}</span>
                  </div>
                )}

                {config.showDob && (
                  <div className="grid grid-cols-[78px_10px_1fr] items-baseline">
                    <span className="font-semibold text-slate-700">D.O.B</span>
                    <span className="text-slate-500 font-bold">:</span>
                    <span className="font-semibold text-slate-800">{formattedDob}</span>
                  </div>
                )}

                {config.showBloodGroup && (
                  <div className="grid grid-cols-[78px_10px_1fr] items-baseline">
                    <span className="font-semibold text-slate-700">Blood Group</span>
                    <span className="text-slate-500 font-bold">:</span>
                    <span className="font-bold text-rose-600">{student.bloodGroup || 'Not Specified'}</span>
                  </div>
                )}

                {config.showAddress && (
                  <div className="grid grid-cols-[78px_10px_1fr] items-start">
                    <span className="font-semibold text-slate-700">Address</span>
                    <span className="text-slate-500 font-bold">:</span>
                    <span className="font-medium text-slate-800 leading-snug line-clamp-2">
                      {student.address || school?.address || 'Not Specified'}
                    </span>
                  </div>
                )}
              </div>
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
        <div className="relative h-[74px] shrink-0 overflow-hidden" style={{ background: waveGradient }}>
          <div className="relative z-10 px-5 pt-2.5 flex items-center justify-between gap-3 text-white">
            <div className="flex items-center gap-2.5 min-w-0">
              <SchoolLogoBadge
                logoUrl={school?.logoUrl}
                schoolName={schoolName}
                sizeClass="w-8 h-8"
                roundedClass="rounded-lg"
                bgClass="bg-white/95"
              />
              <div className="min-w-0">
                <h4 className="font-extrabold text-[11px] uppercase tracking-wider text-white truncate">
                  {schoolName}
                </h4>
                {student.branch && (
                  <p className="text-[8.5px] text-white/85 truncate">{student.branch} Campus</p>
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
            viewBox="0 0 465 22"
            preserveAspectRatio="none"
            className="absolute bottom-0 left-0 w-full h-[22px] z-10 pointer-events-none"
          >
            <path
              d="M0,14 C125,0 285,22 465,6 L465,22 L0,22 Z"
              fill="#ffffff"
            />
          </svg>
        </div>

        {/* Clean Balanced Backside Body */}
        <div className="relative px-5 py-2.5 flex-1 flex flex-col justify-between gap-2 overflow-hidden">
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

          <div className="relative z-10 space-y-2">
            {/* Two-column Emergency Contact + Student Address Row */}
            <div className="grid grid-cols-12 gap-2.5 items-stretch">
              {config.showEmergencyContact && (
                <div
                  className={`${
                    config.showAddress ? 'col-span-5' : 'col-span-12'
                  } p-2.5 rounded-xl bg-slate-50/95 border border-slate-200/80 flex flex-col justify-center gap-1`}
                >
                  <div className="flex items-center gap-1.5">
                    <div
                      className="w-5 h-5 rounded-md flex items-center justify-center text-white shrink-0"
                      style={{ backgroundColor: config.primaryColor }}
                    >
                      <Phone className="w-3 h-3" />
                    </div>
                    <span className="text-[8px] font-extrabold uppercase tracking-wider text-slate-500">
                      Emergency Contact
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-1.5 pl-0.5">
                    <span className="font-mono font-extrabold text-[11.5px] text-slate-900 truncate">
                      {student.emergencyContact || school?.phone || 'Not Specified'}
                    </span>
                    {config.showBloodGroup && student.bloodGroup && (
                      <span className="px-1.5 py-0.5 rounded bg-rose-50 border border-rose-200 text-rose-600 text-[8.5px] font-black shrink-0">
                        {student.bloodGroup}
                      </span>
                    )}
                  </div>
                </div>
              )}

              {config.showAddress && (
                <div
                  className={`${
                    config.showEmergencyContact ? 'col-span-7' : 'col-span-12'
                  } p-2.5 rounded-xl bg-slate-50/95 border border-slate-200/80 flex flex-col justify-center gap-1 min-w-0`}
                >
                  <div className="flex items-center gap-1.5">
                    <div
                      className="w-5 h-5 rounded-md flex items-center justify-center text-white shrink-0"
                      style={{ backgroundColor: config.secondaryColor }}
                    >
                      <MapPin className="w-3 h-3" />
                    </div>
                    <span className="text-[8px] font-extrabold uppercase tracking-wider text-slate-500">
                      Residential Address
                    </span>
                  </div>
                  <p className="text-[9.5px] font-semibold text-slate-800 leading-snug line-clamp-2 pl-0.5">
                    {student.address || 'Address not specified'}
                  </p>
                </div>
              )}
            </div>

            {(config.showFatherDetails || config.showMotherDetails) && (
              <div className="px-2.5 py-1.5 rounded-lg bg-slate-50/80 border border-slate-200/70 grid grid-cols-2 gap-2 text-[9px]">
                {config.showFatherDetails && (
                  <div className="truncate">
                    <span className="font-bold text-slate-400 uppercase text-[7.5px] mr-1">Father:</span>
                    <span className="font-bold text-slate-800">{student.fatherName || '—'}</span>
                    {student.fatherPhone && <span className="font-mono text-slate-600 ml-1">({student.fatherPhone})</span>}
                  </div>
                )}
                {config.showMotherDetails && (
                  <div className="truncate">
                    <span className="font-bold text-slate-400 uppercase text-[7.5px] mr-1">Mother:</span>
                    <span className="font-bold text-slate-800">{student.motherName || '—'}</span>
                    {student.motherPhone && <span className="font-mono text-slate-600 ml-1">({student.motherPhone})</span>}
                  </div>
                )}
              </div>
            )}

            {config.showTransportOrHostel && (
              <div className="px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200/70 flex items-center justify-between text-[9px]">
                <span className="font-semibold text-slate-500">
                  {student.isHosteller ? 'Hostel:' : 'Transport:'}
                </span>
                <span className="font-bold text-slate-900 truncate">
                  {student.isHosteller ? student.hostelText : student.transportText}
                </span>
              </div>
            )}

            {parseInstructionLines(config.instructions).length > 0 && (
              <div className="space-y-0.5 text-[7.5px] text-slate-500 leading-snug px-0.5">
                {parseInstructionLines(config.instructions).map((line, i) => (
                  <p key={i} className="leading-snug">
                    {line}
                  </p>
                ))}
              </div>
            )}
          </div>

          {/* Bottom Row: School Address/Contact + Reduced Principal Signature */}
          <div className="relative z-10 flex items-end justify-between gap-4 pt-2 border-t border-slate-200/80">
            <div className="text-[8.5px] text-slate-600 space-y-0.5 min-w-0">
              <p className="text-[7.5px] font-extrabold uppercase tracking-wider text-slate-400">
                School Address
              </p>
              <p className="font-bold text-slate-800 leading-snug line-clamp-1">
                {school?.address || 'School Campus'}
              </p>
              <p className="font-mono text-[8px] text-slate-500 truncate">
                {[school?.phone ? `Ph: ${school.phone}` : null, school?.email || null]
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

        <div className="h-3 w-full shrink-0" style={{ background: waveGradient }} />
      </div>
    );
  }

  // TEMPLATE 2: CLASSIC PORTRAIT
  const classicHeaderBg = `linear-gradient(90deg, ${config.primaryColor}, ${config.secondaryColor})`;
  if (side === 'front') {
    return (
      <div
        className={`w-full max-w-[310px] sm:w-[310px] h-[495px] shrink-0 rounded-3xl bg-white dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-700 shadow-xl overflow-hidden flex flex-col justify-between font-sans transition-all ${
          printMode ? 'shadow-none border-slate-400 bg-white text-black' : ''
        }`}
      >
        <div className="p-3.5 text-white relative text-center" style={{ background: classicHeaderBg }}>
          <div className="flex items-center justify-center gap-2.5">
            <SchoolLogoBadge
              logoUrl={school?.logoUrl}
              schoolName={schoolName}
              sizeClass="w-10 h-10"
              roundedClass="rounded-xl"
              bgClass="bg-white"
            />
            <div className="text-left overflow-hidden">
              <h4 className="font-black text-xs uppercase tracking-wider leading-tight text-white truncate max-w-[200px]">
                {schoolName}
              </h4>
              <p className="text-[9px] text-white/80 font-medium truncate max-w-[200px]">
                {student.branch
                  ? `${student.branch} Campus`
                  : school?.tagline || ''}
              </p>
            </div>
          </div>

          <div className="mt-2.5 py-1 px-3 bg-white/15 backdrop-blur-sm rounded-lg flex items-center justify-between text-[9px] font-black tracking-wider uppercase text-white/95 border border-white/20">
            <span>{config.cardTitle || 'STUDENT IDENTITY CARD'}</span>
            {config.showAcademicYear && sessionLabel && (
              <span className="font-mono text-amber-300">{sessionLabel}</span>
            )}
          </div>
        </div>

        <div className="p-4 flex flex-col items-center flex-1 space-y-3">
          {config.showPhoto && (
            <div className="relative group">
              <div
                className="w-24 h-28 rounded-2xl overflow-hidden bg-slate-100 dark:bg-slate-800 border-2 shadow-md flex items-center justify-center shrink-0"
                style={{ borderColor: config.primaryColor }}
              >
                {student.photoUrl ? (
                  <img src={student.photoUrl} alt={student.fullName} className="w-full h-full object-cover" />
                ) : (
                  <div className="flex flex-col items-center justify-center text-slate-400 p-2 text-center">
                    <User className="w-10 h-10 text-slate-400 mb-1" />
                    <span className="text-[9px] font-bold">No Photo</span>
                  </div>
                )}
              </div>

              {onPhotoUpload && (
                <label className="absolute inset-0 bg-slate-950/60 rounded-2xl opacity-0 group-hover:opacity-100 flex flex-col items-center justify-center text-white cursor-pointer transition-opacity text-[9px] font-bold gap-1">
                  <Camera className="w-4 h-4" />
                  <span>Change</span>
                  <input type="file" accept="image/*" onChange={onPhotoUpload} className="hidden" />
                </label>
              )}
            </div>
          )}

          <div className="text-center space-y-1 w-full">
            <h3 className="font-black text-slate-900 dark:text-white text-base leading-tight print:text-black">
              {student.fullName}
            </h3>
            <div className="flex items-center justify-center gap-1.5 flex-wrap">
              {config.showClassSection && student.classSection && (
                <span className="px-2.5 py-0.5 rounded-full bg-brand-50 dark:bg-brand-950/60 text-brand-700 dark:text-brand-300 text-[10px] font-extrabold border border-brand-200 dark:border-brand-800">
                  Class: {student.classSection}
                </span>
              )}
              {config.showRollNo &&
                student.rollNo &&
                student.rollNo.trim().toLowerCase() !== (student.studentId || '').trim().toLowerCase() && (
                  <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[10px] font-mono font-bold">
                    Roll #{student.rollNo}
                  </span>
                )}
            </div>
          </div>

          <div className="w-full grid grid-cols-2 gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 text-[10px]">
            <div>
              <span className="text-slate-400 font-medium block">Student ID:</span>
              <span className="font-mono font-black text-brand-700 dark:text-brand-300">
                {student.studentId || '—'}
              </span>
            </div>
            {config.showDob && (
              <div>
                <span className="text-slate-400 font-medium block">Date of Birth:</span>
                <span className="font-bold text-slate-800 dark:text-slate-200">{formattedDob}</span>
              </div>
            )}
            {config.showBloodGroup && (
              <div>
                <span className="text-slate-400 font-medium block">Blood Group:</span>
                <span className="font-black text-rose-500 flex items-center gap-1">
                  <Heart className="w-2.5 h-2.5 fill-rose-500" />
                  {student.bloodGroup || 'Not Specified'}
                </span>
              </div>
            )}
            {config.showEmergencyContact && (
              <div>
                <span className="text-slate-400 font-medium block">Emergency Contact:</span>
                <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                  {student.emergencyContact || 'N/A'}
                </span>
              </div>
            )}
          </div>

          <div className="w-full flex items-end justify-between pt-1 border-t border-slate-100 dark:border-slate-800/80">
            <div className="shrink-0 flex items-center gap-2">
              {config.showBarcode && student.studentId && (
                <IdBarcodeSvg
                  value={student.studentId}
                  className="h-5 w-24 text-slate-800 dark:text-slate-100 print:text-black"
                />
              )}
              {config.showQrCode && (
                <IdQrCodeSvg
                  value={`STU:${student.studentId}|${student.fullName}`}
                  size={34}
                  color={config.secondaryColor}
                />
              )}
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
      </div>
    );
  }

  // CLASSIC PORTRAIT BACK SIDE: Clean Emergency Contact + School Design + Reduced Principal Signature
  return (
    <div
      className={`w-full max-w-[310px] sm:w-[310px] h-[495px] shrink-0 rounded-3xl bg-white dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-700 shadow-xl overflow-hidden flex flex-col justify-between font-sans transition-all ${
        printMode ? 'shadow-none border-slate-400 bg-white text-black' : ''
      }`}
    >
      <div className="p-3.5 text-white text-center" style={{ background: classicHeaderBg }}>
        <div className="flex items-center justify-center gap-2 mb-1">
          <SchoolLogoBadge
            logoUrl={school?.logoUrl}
            schoolName={schoolName}
            sizeClass="w-8 h-8"
            roundedClass="rounded-lg"
            bgClass="bg-white"
          />
          <h4 className="font-black text-[11px] uppercase tracking-wider text-white truncate max-w-[190px]">
            {schoolName}
          </h4>
        </div>
        {sessionLabel && (
          <p className="text-[8.5px] font-mono text-white/80">Session {sessionLabel}</p>
        )}
      </div>

      <div className="p-4 flex-1 flex flex-col justify-between space-y-3 text-[10px]">
        <div className="space-y-2.5">
          {config.showEmergencyContact && (
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 space-y-1">
              <span className="text-[8.5px] font-black uppercase tracking-wider text-slate-400 flex items-center gap-1">
                <Phone className="w-3 h-3 text-brand-600" /> Emergency Contact
              </span>
              <p className="font-mono font-extrabold text-sm text-slate-900 dark:text-white">
                {student.emergencyContact || school?.phone || 'Not Specified'}
              </p>
            </div>
          )}

          {(config.showFatherDetails || config.showMotherDetails) && (
            <div className="space-y-1.5 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
              {config.showFatherDetails && (
                <div className="flex items-center justify-between border-b border-slate-200/60 dark:border-slate-700/60 pb-1">
                  <div>
                    <span className="text-[8px] font-black uppercase text-slate-400 block">Father</span>
                    <span className="font-bold text-slate-900 dark:text-white">{student.fatherName || '—'}</span>
                  </div>
                  <span className="font-mono font-bold text-slate-700 dark:text-slate-200">{student.fatherPhone || '—'}</span>
                </div>
              )}
              {config.showMotherDetails && (
                <div className="flex items-center justify-between pt-0.5">
                  <div>
                    <span className="text-[8px] font-black uppercase text-slate-400 block">Mother</span>
                    <span className="font-bold text-slate-900 dark:text-white">{student.motherName || '—'}</span>
                  </div>
                  <span className="font-mono font-bold text-slate-700 dark:text-slate-200">{student.motherPhone || '—'}</span>
                </div>
              )}
            </div>
          )}

          {config.showAddress && student.address && (
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 space-y-0.5">
              <span className="text-[8.5px] font-black uppercase text-slate-400 flex items-center gap-1">
                <MapPin className="w-3 h-3 text-brand-600" /> Residential Address
              </span>
              <p className="font-medium text-slate-800 dark:text-slate-200 text-[9.5px] leading-snug">
                {student.address}
              </p>
            </div>
          )}

          {config.showTransportOrHostel && (
            <div className="p-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 flex items-center justify-between text-[9.5px]">
              <span className="font-semibold text-slate-500">
                {student.isHosteller ? 'Hostel:' : 'Transport:'}
              </span>
              <span className="font-bold text-slate-900 dark:text-white truncate max-w-[165px]">
                {student.isHosteller ? student.hostelText : student.transportText}
              </span>
            </div>
          )}

          {parseInstructionLines(config.instructions).length > 0 && (
            <div className="p-2 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/60 dark:border-amber-900/60 text-[8px] text-amber-900 dark:text-amber-200/90 leading-snug space-y-0.5">
              {parseInstructionLines(config.instructions).map((line, i) => (
                <p key={i}>{line}</p>
              ))}
            </div>
          )}
        </div>

        <div className="pt-2.5 border-t border-slate-200 dark:border-slate-800 flex items-end justify-between gap-2">
          <div className="text-[8px] text-slate-500 space-y-0.5 min-w-0">
            <p className="font-bold text-slate-700 dark:text-slate-300 leading-tight line-clamp-2">
              {school?.address || 'School Campus'}
            </p>
            <p className="font-mono truncate">
              {[school?.phone ? `Ph: ${school.phone}` : null, school?.email || null]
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

      <div className="h-2 w-full shrink-0" style={{ background: classicHeaderBg }} />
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
  const schoolName = school?.name || 'School Name';
  const schoolAddress = school?.address || 'School Campus Address';
  const joiningFormatted = formatReadableCardDate(staff.joiningDate, 'long');
  const noteResolved = (config.noteTemplate || '').replace(/\{\{schoolName\}\}/gi, schoolName);
  const qrPayload = `EMP:${staff.employeeId}|${staff.fullName}|${staff.department}|${schoolName}`;
  const validTillValue = config.validTill?.trim() || school?.academicYear || 'N/A';

  if (config.templateId === 'corporate-wave') {
    const tableRowStyle = { backgroundColor: config.tableTintColor || '#eaf4fd' };

    if (side === 'front') {
      const frontRows = [
        config.showDepartment ? { label: 'Department:', value: staff.department || 'N/A' } : null,
        config.showEmployeeId ? { label: 'Employee ID:', value: staff.employeeId || 'N/A', mono: true } : null,
        config.showJoiningDate ? { label: 'Date of Joining:', value: joiningFormatted } : null,
        config.showPhone ? { label: 'Contact:', value: staff.phone || 'N/A', mono: true } : null,
        config.showEmail ? { label: 'Email:', value: staff.email || 'N/A' } : null,
      ].filter(Boolean) as Array<{ label: string; value: string; mono?: boolean }>;

      return (
        <div
          className={`w-full max-w-[310px] sm:w-[310px] h-[495px] shrink-0 rounded-3xl bg-white border border-slate-200 shadow-xl overflow-hidden flex flex-col justify-between font-sans text-slate-900 select-none ${
            printMode ? 'shadow-none border-slate-300' : ''
          }`}
        >
          <div>
            <div className="relative h-[155px] w-full overflow-hidden">
              <svg viewBox="0 0 310 155" preserveAspectRatio="none" className="absolute inset-0 w-full h-full">
                <path
                  d="M0,70 C55,115 95,120 155,75 C215,125 265,120 310,60 L310,155 L0,155 Z"
                  fill="#ffffff"
                />
                <path
                  d="M0,74 C45,112 86,118 155,95 C220,122 268,116 310,68 L310,0 L0,0 Z"
                  fill={config.secondaryColor}
                />
                <path
                  d="M0,0 L310,0 L310,48 L175,92 C160,97 150,97 135,92 L0,48 Z"
                  fill={config.primaryColor}
                />
              </svg>

              <div className="relative z-10 px-5 pt-4 flex items-center justify-center gap-2.5">
                <SchoolLogoBadge
                  logoUrl={school?.logoUrl}
                  schoolName={schoolName}
                  sizeClass="w-9 h-9"
                  roundedClass="rounded-xl"
                  bgClass="bg-white/95"
                />
                <h4 className="font-extrabold text-[11.5px] uppercase tracking-wider leading-tight text-white line-clamp-2 max-w-[185px] text-left">
                  {schoolName}
                </h4>
              </div>
            </div>

            {config.showPhoto && (
              <div className="relative z-20 -mt-[82px] flex justify-center">
                <div className="w-[116px] h-[116px] rounded-full overflow-hidden bg-slate-100 border-[4px] border-white shadow-lg flex items-center justify-center">
                  {staff.photoUrl ? (
                    <img src={staff.photoUrl} alt={staff.fullName} className="w-full h-full object-cover" />
                  ) : (
                    <div className="flex flex-col items-center justify-center text-slate-400">
                      <User className="w-10 h-10 mb-0.5" />
                      <span className="text-[9px] font-bold">No Photo</span>
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="px-4 pt-3 text-center">
              <h3
                className="font-serif font-extrabold text-[18px] uppercase tracking-tight leading-snug"
                style={{ color: config.primaryColor }}
              >
                {staff.fullName}
              </h3>

              {config.showDesignation && (
                <div className="mt-1.5 flex justify-center">
                  <span
                    className="inline-block px-4 py-1 rounded-md text-[11px] font-bold text-white shadow-xs"
                    style={{ backgroundColor: config.secondaryColor }}
                  >
                    {staff.designation || 'Staff Member'}
                  </span>
                </div>
              )}
            </div>

            <div className="px-4 pt-3.5">
              <div className="rounded-xl overflow-hidden border border-white/80 divide-y divide-white">
                {frontRows.map((row) => (
                  <div
                    key={row.label}
                    className="grid grid-cols-[105px_1fr] items-center px-3 py-1.5 text-[10.5px]"
                    style={tableRowStyle}
                  >
                    <span className="font-bold text-slate-900">{row.label}</span>
                    <span className={`font-medium text-slate-800 truncate ${row.mono ? 'font-mono text-[10px]' : ''}`}>
                      {row.value}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="relative pt-3">
            <div className="px-4 pb-2 flex items-end justify-between relative z-10">
              {config.showQrCode ? (
                <div className="p-1 bg-white rounded-md shadow-xs border border-slate-100">
                  <IdQrCodeSvg value={qrPayload} size={46} color={config.primaryColor} />
                </div>
              ) : (
                <div />
              )}
              {config.showBarcode && staff.employeeId && (
                <div className="bg-white/90 px-1.5 py-0.5 rounded">
                  <IdBarcodeSvg value={staff.employeeId} className="h-6 w-28 text-slate-900" />
                </div>
              )}
            </div>

            <svg viewBox="0 0 310 54" preserveAspectRatio="none" className="w-full h-12 -mt-6 block">
              <path d="M175,54 C210,16 250,4 310,34 L310,54 Z" fill={config.secondaryColor} />
              <path d="M55,54 L145,10 C158,3 172,4 185,12 L255,54 Z" fill={config.primaryColor} />
            </svg>
          </div>
        </div>
      );
    }

    const backRows = [
      config.showEmergencyContact
        ? { label: 'Emergency Contact:', value: staff.emergencyContact || staff.phone || 'N/A', mono: true }
        : null,
      config.showBloodGroup ? { label: 'Blood Group:', value: staff.bloodGroup || 'Not Specified' } : null,
      config.showValidTill ? { label: 'Valid Till:', value: validTillValue } : null,
    ].filter(Boolean) as Array<{ label: string; value: string; mono?: boolean }>;

    return (
      <div
        className={`w-full max-w-[310px] sm:w-[310px] h-[495px] shrink-0 rounded-3xl bg-white border border-slate-200 shadow-xl overflow-hidden flex flex-col justify-between font-sans text-slate-900 select-none ${
          printMode ? 'shadow-none border-slate-300' : ''
        }`}
      >
        <div>
          <div className="relative pb-9 overflow-hidden">
            <svg viewBox="0 0 310 148" preserveAspectRatio="none" className="absolute inset-0 w-full h-full">
              <path
                d="M0,78 C55,118 96,120 155,95 C220,122 268,116 310,68 L310,0 L0,0 Z"
                fill={config.secondaryColor}
              />
              <path
                d="M0,0 L310,0 L310,52 L175,110 C160,116 150,116 135,110 L0,52 Z"
                fill={config.primaryColor}
              />
            </svg>

            <div className="relative z-10 px-5 pt-4 pb-3 text-center text-white space-y-1">
              <p className="text-[10px] font-black uppercase tracking-wider" style={{ color: config.secondaryColor }}>
                {config.addressHeaderLabel || 'SCHOOL ADDRESS'}
              </p>
              <p className="text-[11px] font-extrabold leading-tight">{schoolName}</p>
              <p className="text-[9.5px] text-white/85 leading-snug line-clamp-2">
                {schoolAddress}
                {staff.branch ? ` • ${staff.branch} Branch` : ''}
              </p>
            </div>
          </div>

          <div className="relative z-20 -mt-9 flex justify-center">
            <div className="w-16 h-16 rounded-full bg-white shadow-md border border-slate-100 flex items-center justify-center p-1.5">
              <SchoolLogoBadge
                logoUrl={school?.logoUrl}
                schoolName={schoolName}
                sizeClass="w-12 h-12"
                roundedClass="rounded-full"
                bgClass="bg-white"
              />
            </div>
          </div>

          <div className="px-4 pt-2 text-center">
            <h3
              className="font-serif font-extrabold text-[17px] uppercase tracking-wide"
              style={{ color: config.primaryColor }}
            >
              {config.cardTitle || 'STAFF ID CARD'}
            </h3>
          </div>

          <div className="px-4 pt-3">
            <div className="rounded-xl overflow-hidden border border-white/80 divide-y divide-white">
              {backRows.map((row) => (
                <div
                  key={row.label}
                  className="grid grid-cols-[120px_1fr] items-center px-3 py-1.5 text-[10.5px]"
                  style={tableRowStyle}
                >
                  <span className="font-bold text-slate-900">{row.label}</span>
                  <span className={`font-medium text-slate-800 truncate ${row.mono ? 'font-mono text-[10px]' : ''}`}>
                    {row.value}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {noteResolved.trim() && (
            <div className="px-5 pt-3.5 text-[9.5px] text-slate-700 leading-relaxed font-serif">
              <span className="font-extrabold">Note: </span>
              {noteResolved}
            </div>
          )}

          {config.showSignature && (
            <div className="px-6 pt-4 flex justify-center">
              <CompactSignatureBlock
                signatureImageUrl={config.signatureImageUrl}
                principalName={school?.principalName}
                showPrincipalName={config.showPrincipalName}
                label={config.signatoryLabel || 'AUTHORIZED SIGNATURE'}
                color={config.primaryColor}
                align="center"
              />
            </div>
          )}
        </div>

        <div className="relative pt-3">
          <div className="px-4 pb-2 flex items-end justify-between relative z-10">
            {config.showQrCode ? (
              <div className="p-1 bg-white rounded-md shadow-xs border border-slate-100">
                <IdQrCodeSvg value={qrPayload} size={46} color={config.primaryColor} />
              </div>
            ) : (
              <div />
            )}
          </div>

          <svg viewBox="0 0 310 54" preserveAspectRatio="none" className="w-full h-12 -mt-6 block">
            <path d="M175,54 C210,16 250,4 310,34 L310,54 Z" fill={config.secondaryColor} />
            <path d="M55,54 L145,10 C158,3 172,4 185,12 L255,54 Z" fill={config.primaryColor} />
          </svg>
        </div>
      </div>
    );
  }

  // STAFF CLASSIC PORTRAIT TEMPLATE
  const headerGrad = `linear-gradient(90deg, ${config.primaryColor}, ${config.secondaryColor})`;
  if (side === 'front') {
    return (
      <div
        className={`w-full max-w-[310px] sm:w-[310px] h-[495px] shrink-0 rounded-3xl bg-white dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-700 shadow-xl overflow-hidden flex flex-col justify-between font-sans ${
          printMode ? 'shadow-none border-slate-400 bg-white text-black' : ''
        }`}
      >
        <div className="p-3.5 text-white text-center" style={{ background: headerGrad }}>
          <div className="flex items-center justify-center gap-2.5">
            <SchoolLogoBadge
              logoUrl={school?.logoUrl}
              schoolName={schoolName}
              sizeClass="w-10 h-10"
              roundedClass="rounded-xl"
              bgClass="bg-white"
            />
            <div className="text-left overflow-hidden">
              <h4 className="font-black text-xs uppercase tracking-wider leading-tight text-white truncate max-w-[200px]">
                {schoolName}
              </h4>
              <p className="text-[9px] text-white/80 font-medium truncate max-w-[200px]">
                {staff.branch ? `${staff.branch} Campus` : school?.tagline || 'Staff Credential'}
              </p>
            </div>
          </div>

          <div className="mt-2.5 py-1 px-3 bg-white/15 rounded-lg flex items-center justify-between text-[9px] font-black tracking-wider uppercase text-white border border-white/20">
            <span>{config.cardTitle || 'STAFF ID CARD'}</span>
            {config.showValidTill && validTillValue !== 'N/A' && (
              <span className="font-mono text-amber-300">{validTillValue}</span>
            )}
          </div>
        </div>

        <div className="p-4 flex flex-col items-center flex-1 space-y-3">
          {config.showPhoto && (
            <div
              className="w-24 h-28 rounded-2xl overflow-hidden bg-slate-100 border-2 shadow-md flex items-center justify-center"
              style={{ borderColor: config.secondaryColor }}
            >
              {staff.photoUrl ? (
                <img src={staff.photoUrl} alt={staff.fullName} className="w-full h-full object-cover" />
              ) : (
                <div className="flex flex-col items-center justify-center text-slate-400">
                  <User className="w-10 h-10 mb-1" />
                  <span className="text-[9px] font-bold">No Photo</span>
                </div>
              )}
            </div>
          )}

          <div className="text-center space-y-1">
            <h3 className="font-black text-slate-900 dark:text-white text-base leading-tight">
              {staff.fullName}
            </h3>
            <div className="flex items-center justify-center gap-1.5 flex-wrap">
              {config.showDesignation && (
                <span className="px-2.5 py-0.5 rounded-full bg-brand-50 text-brand-700 text-[10px] font-extrabold border border-brand-200">
                  {staff.designation}
                </span>
              )}
              {config.showDepartment && (
                <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-bold">
                  {staff.department}
                </span>
              )}
            </div>
          </div>

          <div className="w-full grid grid-cols-2 gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-100 text-[10px]">
            {config.showEmployeeId && (
              <div>
                <span className="text-slate-400 font-medium block">Employee ID:</span>
                <span className="font-mono font-black text-slate-900">{staff.employeeId || '—'}</span>
              </div>
            )}
            {config.showJoiningDate && (
              <div>
                <span className="text-slate-400 font-medium block">Joining Date:</span>
                <span className="font-bold text-slate-800">{joiningFormatted}</span>
              </div>
            )}
            {config.showPhone && (
              <div>
                <span className="text-slate-400 font-medium block">Contact:</span>
                <span className="font-mono font-bold text-slate-800">{staff.phone || 'N/A'}</span>
              </div>
            )}
            {config.showEmail && (
              <div className="overflow-hidden">
                <span className="text-slate-400 font-medium block">Email:</span>
                <span className="font-medium text-slate-800 truncate block">{staff.email || 'N/A'}</span>
              </div>
            )}
          </div>

          <div className="w-full flex items-end justify-between pt-1 border-t border-slate-100">
            <div>
              {config.showQrCode && <IdQrCodeSvg value={qrPayload} size={36} color={config.primaryColor} />}
            </div>
            {config.showSignature && (
              <CompactSignatureBlock
                signatureImageUrl={config.signatureImageUrl}
                principalName={school?.principalName}
                showPrincipalName={config.showPrincipalName}
                label={config.signatoryLabel || 'AUTHORIZED SIGNATURE'}
                color={config.primaryColor}
                align="right"
              />
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`w-full max-w-[310px] sm:w-[310px] h-[495px] shrink-0 rounded-3xl bg-white dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-700 shadow-xl overflow-hidden flex flex-col justify-between font-sans ${
        printMode ? 'shadow-none border-slate-400 bg-white text-black' : ''
      }`}
    >
      <div className="p-3 bg-slate-900 text-white text-center">
        <h4 className="font-black text-[11px] uppercase tracking-wider text-amber-300">
          {config.addressHeaderLabel || 'SCHOOL ADDRESS'}
        </h4>
        <p className="text-[9px] text-slate-300">{schoolName}</p>
      </div>
      <div className="p-4 flex-1 flex flex-col justify-between space-y-3 text-[10px]">
        <div className="space-y-2">
          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 space-y-1.5">
            {config.showEmergencyContact && (
              <div className="flex justify-between">
                <span className="text-slate-500 font-semibold">Emergency Contact:</span>
                <span className="font-mono font-bold text-slate-900">{staff.emergencyContact || staff.phone || 'N/A'}</span>
              </div>
            )}
            {config.showBloodGroup && (
              <div className="flex justify-between">
                <span className="text-slate-500 font-semibold">Blood Group:</span>
                <span className="font-bold text-rose-600">{staff.bloodGroup || 'Not Specified'}</span>
              </div>
            )}
            {config.showValidTill && (
              <div className="flex justify-between">
                <span className="text-slate-500 font-semibold">Valid Till:</span>
                <span className="font-bold text-slate-900">{validTillValue}</span>
              </div>
            )}
          </div>
          {noteResolved.trim() && (
            <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200/70 text-[9px] text-amber-950 leading-relaxed">
              <span className="font-bold">Note: </span>
              {noteResolved}
            </div>
          )}
        </div>

        <div className="pt-2 border-t border-slate-200 flex items-end justify-between gap-2">
          <div className="text-[8px] text-slate-500 space-y-0.5 min-w-0">
            <p className="font-bold text-slate-700 leading-tight line-clamp-2">{schoolAddress}</p>
            <p className="font-mono truncate">
              {[school?.phone ? `Ph: ${school.phone}` : null, school?.email || null]
                .filter(Boolean)
                .join(' • ')}
            </p>
          </div>
          {config.showSignature && (
            <CompactSignatureBlock
              signatureImageUrl={config.signatureImageUrl}
              principalName={school?.principalName}
              showPrincipalName={config.showPrincipalName}
              label={config.signatoryLabel || 'AUTHORIZED SIGNATURE'}
              color={config.primaryColor}
              align="right"
            />
          )}
        </div>
      </div>
    </div>
  );
};
