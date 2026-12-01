// @ts-nocheck
import { numberToWords } from './numberToWords';
import { resolveMediaUrl } from './mediaUtils';

export interface FormattedPayslipData {
  companyName: string;
  companyAddress: string;
  monthYearTitle: string;
  employeeName: string;
  employeeCode: string;
  designation: string;
  department: string;
  dateOfJoining: string;
  panCard: string;
  workLocation: string;
  gender: string;
  bankAccountNumber: string;
  bankName: string;
  uanNumber: string;
  pfAccountNumber: string;
  totalWorkingDays: number | string;
  lopDays: number | string;
  paidDays: number | string;
  earnings: { name: string; amount: number }[];
  deductions: { name: string; amount: number }[];
  totalEarnings: number;
  totalDeductions: number;
  netSalary: number;
  inWords: string;
  logoUrl?: string;
}

export function formatNum(num: number): string {
  if (isNaN(num) || num === null || num === undefined) return '0.00';
  return Number(num).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

function formatDateToDDMMYYYY(dateStr?: string): string {
  if (!dateStr) return '06/04/2026';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const year = d.getFullYear();
    return `${day}/${month}/${year}`;
  } catch {
    return dateStr;
  }
}

export function getDaysInMonthStr(monthLabel?: string, yearVal?: number): number {
  if (!monthLabel) return 31;
  const mLower = String(monthLabel).toLowerCase();
  const months = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
  const mIndex = months.findIndex(m => mLower.includes(m));
  if (mIndex >= 0) {
    const yr = yearVal || 2026;
    return new Date(yr, mIndex + 1, 0).getDate();
  }
  return 31;
}

export function resolvePayslipData(p: any, staffMember?: any, schoolProfile?: any): FormattedPayslipData {
  const staff = staffMember || {};

  // Company Name & Address dynamically from Settings (schoolProfile)
  const companyName = (
    schoolProfile?.schoolName ||
    schoolProfile?.name ||
    schoolProfile?.companyName ||
    'School Name'
  ).trim();
  
  const rawAddr = schoolProfile?.address || '';
  const companyAddress = (
    rawAddr ||
    [schoolProfile?.city, schoolProfile?.state, schoolProfile?.pinCode || schoolProfile?.pincode].filter(Boolean).join(', ') ||
    ''
  ).trim();

  // Month & Year
  let rawMonth = String(p?.month || '').trim();
  if (p?.year && !rawMonth.includes(String(p.year))) {
    rawMonth = `${rawMonth} ${p.year}`;
  }
  const monthYearTitle = rawMonth ? `PAY SLIP FOR THE MONTH OF ${rawMonth.toUpperCase()}` : 'PAY SLIP';

  // Employee Name (Title Case preserving natural casing)
  let employeeName = (
    p?.employeeName ||
    (staff?.firstName ? `${staff.firstName} ${staff.lastName || ''}`.trim() : '') ||
    staff?.name ||
    p?.staffName ||
    ''
  ).trim();
  if (employeeName && employeeName === employeeName.toUpperCase()) {
    employeeName = employeeName.replace(/\w\S*/g, (txt) => txt.charAt(0).toUpperCase() + txt.substr(1).toLowerCase());
  }

  // Employee Code
  const employeeCode = p?.empId || staff?.empId || staff?.employeeId || staff?.id || '';

  // Designation
  const designation = p?.designation || staff?.designation || '';

  // Department
  const department = p?.department || staff?.department || '';

  // Date of Joining
  const rawJoining = staff?.joiningDate || p?.dateOfJoining || p?.joiningDate || '';
  const dateOfJoining = rawJoining ? formatDateToDDMMYYYY(rawJoining) : '-';

  // PAN Card
  const panCard = p?.panCard || p?.panNumber || staff?.panNumber || (staff as any)?.pan || '-';

  // Work Location
  const workLocation = p?.workLocation || p?.branch || staff?.branch || staff?.city || schoolProfile?.city || schoolProfile?.branch || '-';

  // Gender
  const gender = p?.gender || staff?.gender || '-';

  // Bank Info
  const bankAccountNumber = p?.bankAccount || staff?.bankDetails?.accountNumber || (staff as any)?.bankAccount || (staff as any)?.accountNumber || '-';
  const bankName = p?.bankName || staff?.bankDetails?.bankName || (staff as any)?.bankName || '-';

  // UAN & PF
  const uanNumber = p?.uanNumber || staff?.uanNumber || (staff as any)?.uan || (staff as any)?.uanNumber || '-';
  const pfAccountNumber = p?.pfNumber || p?.pfAccountNumber || staff?.pfNumber || (staff as any)?.pfAccountNumber || '-';

  // Days Calculation
  const totalWorkingDays = Number(p?.totalWorkingDays) || getDaysInMonthStr(p?.month, p?.year);
  let lopDays = 0;
  if (p?.lopDays !== undefined) {
    lopDays = Number(p.lopDays);
  } else if (p?.leaveDetails?.unpaidLeaveDays !== undefined) {
    lopDays = Number(p.leaveDetails.unpaidLeaveDays);
  } else if (Number(p?.lopDeduction) > 0) {
    lopDays = 1;
  }
  const paidDays = p?.paidDays !== undefined ? Number(p.paidDays) : Math.max(0, totalWorkingDays - lopDays);

  // Earnings Resolution
  let earningsList: { name: string; amount: number }[] = [];
  if (Array.isArray(p?.earnings) && p.earnings.length > 0 && p.earnings.some((e: any) => Number(e.amount) > 0)) {
    earningsList = p.earnings
      .filter((e: any) => Number(e.amount) > 0)
      .map((e: any) => ({ name: e.name, amount: Number(e.amount) }));
  } else {
    const rawGross = Number(p?.grossSalary) || 0;
    const basic = Number(p?.basicSalary) || (rawGross > 0 ? Math.round(rawGross * 0.5) : 0);
    const hra = Number(p?.hra) || (basic > 0 ? Math.round(basic * 0.4) : 0);
    const conveyance = Number((p as any)?.conveyance) || Number((p as any)?.travelAllowance) || 0;
    const medical = Number((p as any)?.medical) || Number((p as any)?.medicalAllowance) || 0;
    const special = Math.max(0, rawGross - (basic + hra + conveyance + medical));

    earningsList = [
      { name: 'Basic', amount: basic },
      { name: 'HRA', amount: hra },
    ];
    if (conveyance > 0) earningsList.push({ name: 'Conveyance Allowance', amount: conveyance });
    if (medical > 0) earningsList.push({ name: 'Medical', amount: medical });
    if (special > 0) earningsList.push({ name: 'Special Allowance', amount: special });
    if (earningsList.length === 0 || earningsList.every(e => e.amount === 0)) {
      earningsList = [
        { name: 'Basic', amount: rawGross },
        { name: 'HRA', amount: 0 },
        { name: 'Conveyance Allowance', amount: 0 },
        { name: 'Medical', amount: 0 },
        { name: 'Special Allowance', amount: 0 },
      ];
    }
  }

  // Deductions Resolution
  let deductionsList: { name: string; amount: number }[] = [];
  if (Array.isArray(p?.deductions) && p.deductions.length > 0 && p.deductions.some((d: any) => Number(d.amount) > 0)) {
    deductionsList = p.deductions
      .filter((d: any) => Number(d.amount) > 0)
      .map((d: any) => ({ name: d.name, amount: Number(d.amount) }));
  } else {
    const pt = Number((p as any)?.professionalTax) || Number(p?.otherDeductions) || 0;
    const pf = Number(p?.pfDeduction) || Number((p as any)?.employeePf) || 0;
    const other = Number((p as any)?.other) || (Number(p?.lopDeduction) > 0 ? Number(p.lopDeduction) : 0);

    deductionsList = [
      { name: 'Professional Tax', amount: pt },
      { name: 'PF', amount: pf },
      { name: 'Other Deductions', amount: other },
    ];
  }

  const totalEarnings = Number(p?.grossSalary) || earningsList.reduce((sum, e) => sum + e.amount, 0);
  const totalDeductions = deductionsList.reduce((sum, d) => sum + d.amount, 0);
  const netSalary = Number(p?.netSalary) || Math.max(0, totalEarnings - totalDeductions);

  let words = numberToWords(netSalary);
  if (!words.toLowerCase().startsWith('rupees')) {
    words = `Rupees ${words}`;
  }

  const logoUrl = schoolProfile?.logoUrl
    ? resolveMediaUrl(schoolProfile.logoUrl)
    : (schoolProfile?.logo ? resolveMediaUrl(schoolProfile.logo) : '/pirnav-school-logo.png');

  return {
    companyName,
    companyAddress,
    monthYearTitle,
    employeeName,
    employeeCode,
    designation,
    department,
    dateOfJoining,
    panCard,
    workLocation,
    gender,
    bankAccountNumber,
    bankName,
    uanNumber,
    pfAccountNumber,
    totalWorkingDays,
    lopDays,
    paidDays,
    earnings: earningsList,
    deductions: deductionsList,
    totalEarnings,
    totalDeductions,
    netSalary,
    inWords: words,
    logoUrl
  };
}

export function generatePayslipHtml(p: any, staffMember?: any, schoolProfile?: any, autoPrint = false): string {
  const d = resolvePayslipData(p, staffMember, schoolProfile);

  const maxRows = Math.max(d.earnings.length, d.deductions.length, 5);

  const tableRows = Array.from({ length: maxRows }).map((_, i) => {
    const earn = d.earnings[i];
    const ded = d.deductions[i];
    return `
      <tr>
        <td style="padding: 2.5px 10px; font-size: 11px; color: #000000; vertical-align: middle;">
          ${earn ? earn.name : ''}
        </td>
        <td style="padding: 2.5px 12px; font-size: 11px; text-align: right; color: #000000; border-right: 1px solid #777777; font-variant-numeric: tabular-nums; vertical-align: middle;">
          ${earn ? formatNum(earn.amount) : ''}
        </td>
        <td style="padding: 2.5px 10px; font-size: 11px; color: #000000; vertical-align: middle;">
          ${ded ? ded.name : ''}
        </td>
        <td style="padding: 2.5px 12px; font-size: 11px; text-align: right; color: #000000; font-variant-numeric: tabular-nums; vertical-align: middle;">
          ${ded ? formatNum(ded.amount) : ''}
        </td>
      </tr>
    `;
  }).join('');

  return `
    <!DOCTYPE html>
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <title>Payslip - ${d.employeeName} - ${d.monthYearTitle}</title>
        <style>
          @page {
            size: A4 portrait;
            margin: 10mm;
          }
          @media print {
            html, body {
              margin: 0 !important;
              padding: 0 !important;
              background: #ffffff !important;
              -webkit-print-color-adjust: exact !important;
              print-color-adjust: exact !important;
            }
            .payslip-container {
              box-shadow: none !important;
              border: 1px solid #777777 !important;
              max-width: 100% !important;
              margin: 0 auto !important;
              page-break-after: avoid !important;
              page-break-inside: avoid !important;
            }
            .no-print {
              display: none !important;
            }
          }
          * {
            box-sizing: border-box;
            margin: 0;
            padding: 0;
          }
          body {
            font-family: Arial, Helvetica, sans-serif;
            background: #f1f5f9;
            padding: 24px;
            color: #000000;
            font-size: 11px;
            line-height: 1.35;
          }
          .payslip-container {
            max-width: 820px;
            margin: 0 auto;
            background: #ffffff;
            border: 1px solid #777777;
            box-shadow: 0 4px 12px rgba(0, 0, 0, 0.08);
          }
          .header-table {
            width: 100%;
            border-collapse: collapse;
            border-bottom: 1px solid #777777;
          }
          .header-table td {
            padding: 8px 12px 6px 12px;
            vertical-align: middle;
          }
          .company-title {
            color: #007b83;
            font-size: 14.5px;
            font-weight: bold;
            letter-spacing: 0.3px;
            text-transform: uppercase;
            text-align: center;
          }
          .company-address {
            font-size: 11px;
            color: #222222;
            text-align: center;
            margin-top: 3px;
          }
          .payslip-title {
            font-size: 12px;
            font-weight: bold;
            color: #000000;
            text-align: center;
            margin-top: 6px;
            letter-spacing: 0.5px;
            text-transform: uppercase;
          }
          .employee-name-row {
            padding: 4px 10px;
            font-size: 11.5px;
            border-bottom: 1px solid #777777;
            background: #ffffff;
          }
          .employee-name-row .lbl {
            font-weight: bold;
            color: #000000;
          }
          .employee-name-row .val {
            font-weight: normal;
            color: #000000;
          }
          .info-table {
            width: 100%;
            border-collapse: collapse;
            border-bottom: 1px solid #777777;
          }
          .info-table td {
            padding: 2px 10px;
            font-size: 11px;
            vertical-align: middle;
            color: #000000;
            line-height: 1.4;
          }
          .info-table .lbl-col {
            color: #000000;
            width: 20%;
            font-weight: normal;
          }
          .info-table .val-col {
            color: #000000;
            font-weight: normal;
            width: 30%;
          }
          .info-table .val-col.divider {
            border-right: 1px solid #777777;
          }
          .salary-table {
            width: 100%;
            border-collapse: collapse;
          }
          .salary-table th {
            padding: 4px 10px;
            font-size: 11px;
            font-weight: bold;
            color: #000000;
            border-bottom: 1px solid #777777;
          }
          .salary-table th.center {
            text-align: center;
          }
          .salary-table th.right {
            text-align: right;
            padding-right: 12px;
          }
          .salary-table th.divider {
            border-right: 1px solid #777777;
          }
          .tot-row td {
            padding: 4px 10px;
            font-size: 11px;
            font-weight: bold;
            border-top: 1px solid #777777;
            border-bottom: 1px solid #777777;
            color: #000000;
            background: #ffffff;
          }
          .net-row td {
            padding: 4px 10px;
            font-size: 11px;
            font-weight: bold;
            border-bottom: 1px solid #777777;
            color: #000000;
            background: #ffffff;
          }
          .words-row td {
            padding: 4px 10px;
            font-size: 11px;
            color: #000000;
            background: #ffffff;
          }
          .disclaimer {
            text-align: center;
            font-size: 10px;
            color: #333333;
            margin-top: 5px;
            font-family: Arial, Helvetica, sans-serif;
          }
        </style>
      </head>
      <body>
        <div class="payslip-container">
          <!-- Top Header -->
          <table class="header-table">
            <tr>
              <td style="width: 180px; text-align: left;">
                <img
                  src="${d.logoUrl}"
                  alt="${d.companyName}"
                  style="max-height: 48px; max-width: 160px; object-fit: contain; display: block;"
                  onerror="this.onerror=null; this.style.display='none';"
                />
              </td>
              <td style="text-align: center;">
                <div class="company-title">${d.companyName}</div>
                <div class="company-address">${d.companyAddress}</div>
                <div class="payslip-title">${d.monthYearTitle}</div>
              </td>
              <td style="width: 40px;"></td>
            </tr>
          </table>

          <!-- Employee Name Full Width Bar -->
          <div class="employee-name-row">
            <span class="lbl">Employee Name: </span><span class="val">${d.employeeName}</span>
          </div>

          <!-- Employee Details 4 Columns Grid (7 Rows matching reference payslip) -->
          <table class="info-table">
            <tbody>
              <tr>
                <td class="lbl-col">Employee Code</td>
                <td class="val-col divider">${d.employeeCode}</td>
                <td class="lbl-col">Bank A/C Number</td>
                <td class="val-col">${d.bankAccountNumber}</td>
              </tr>
              <tr>
                <td class="lbl-col">Designation</td>
                <td class="val-col divider">${d.designation}</td>
                <td class="lbl-col">Bank Name</td>
                <td class="val-col">${d.bankName}</td>
              </tr>
              <tr>
                <td class="lbl-col">Department</td>
                <td class="val-col divider">${d.department}</td>
                <td class="lbl-col">UAN Number</td>
                <td class="val-col">${d.uanNumber}</td>
              </tr>
              <tr>
                <td class="lbl-col">Date of Joining</td>
                <td class="val-col divider">${d.dateOfJoining}</td>
                <td class="lbl-col">PF A/C Number</td>
                <td class="val-col">${d.pfAccountNumber}</td>
              </tr>
              <tr>
                <td class="lbl-col">PAN Card</td>
                <td class="val-col divider">${d.panCard}</td>
                <td class="lbl-col">Total Working Days</td>
                <td class="val-col">${d.totalWorkingDays}</td>
              </tr>
              <tr>
                <td class="lbl-col">Work location</td>
                <td class="val-col divider">${d.workLocation}</td>
                <td class="lbl-col">LOP Days</td>
                <td class="val-col">${d.lopDays}</td>
              </tr>
              <tr>
                <td class="lbl-col">Gender</td>
                <td class="val-col divider">${d.gender}</td>
                <td class="lbl-col">Paid Days</td>
                <td class="val-col">${d.paidDays}</td>
              </tr>
            </tbody>
          </table>

          <!-- Earnings and Deductions Side-by-Side Table -->
          <table class="salary-table">
            <thead>
              <tr>
                <th style="width: 35%; text-align: left; padding: 4px 10px;">EARNINGS</th>
                <th style="width: 15%; text-align: right; padding: 4px 12px; border-right: 1px solid #777777;">AMOUNT</th>
                <th style="width: 35%; text-align: left; padding: 4px 10px;">DEDUCTIONS</th>
                <th style="width: 15%; text-align: right; padding: 4px 12px;">AMOUNT</th>
              </tr>
            </thead>
            <tbody>
              ${tableRows}
              <tr class="tot-row">
                <td style="font-weight: bold; padding: 4px 10px;">TOTAL EARNINGS</td>
                <td style="text-align: right; font-weight: bold; border-right: 1px solid #777777; font-variant-numeric: tabular-nums; padding: 4px 12px;">
                  ${formatNum(d.totalEarnings)}
                </td>
                <td style="font-weight: bold; padding: 4px 10px;">TOTAL DEDUCTIONS</td>
                <td style="text-align: right; font-weight: bold; font-variant-numeric: tabular-nums; padding: 4px 12px;">
                  ${formatNum(d.totalDeductions)}
                </td>
              </tr>
              <tr class="net-row">
                <td style="font-weight: bold; padding: 4px 10px;">NET SALARY</td>
                <td style="border-right: 1px solid #777777;"></td>
                <td></td>
                <td style="text-align: right; font-weight: bold; font-variant-numeric: tabular-nums; padding: 4px 12px;">
                  ${formatNum(d.netSalary)}
                </td>
              </tr>
              <tr class="words-row">
                <td style="font-weight: bold; padding: 4px 10px; vertical-align: top;">IN WORDS</td>
                <td colspan="3" style="font-weight: normal; padding: 4px 10px;">
                  ${d.inWords}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- Footer Disclaimer Note -->
        <div class="disclaimer">
          *This is a system generated payslip and does not require signature.
        </div>

        ${autoPrint ? `
          <script>
            window.onload = function() {
              setTimeout(function() {
                window.print();
              }, 300);
            };
          </script>
        ` : ''}
      </body>
    </html>
  `;
}

export function printPayslip(p: any, staffMember?: any, schoolProfile?: any): boolean {
  const printWindow = window.open('', '_blank');
  if (!printWindow) return false;
  printWindow.document.open();
  printWindow.document.write(generatePayslipHtml(p, staffMember, schoolProfile, true));
  printWindow.document.close();
  return true;
}

export function viewPayslipInWindow(p: any, staffMember?: any, schoolProfile?: any): boolean {
  const win = window.open('', '_blank');
  if (!win) return false;
  win.document.open();
  win.document.write(generatePayslipHtml(p, staffMember, schoolProfile, false));
  win.document.close();
  return true;
}

// Pure client-side PDF Generator for Payslip
function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(',')[1] || '';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function buildPdfFromJpeg(jpegBytes: Uint8Array, imgWidth: number, imgHeight: number): Uint8Array {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let currentOffset = 0;

  const pushStr = (str: string) => {
    const bytes = encoder.encode(str);
    chunks.push(bytes);
    currentOffset += bytes.length;
  };

  const pushBytes = (bytes: Uint8Array) => {
    chunks.push(bytes);
    currentOffset += bytes.length;
  };

  const startObj = (id: number) => {
    offsets[id] = currentOffset;
    pushStr(`${id} 0 obj\n`);
  };

  const endObj = () => {
    pushStr(`endobj\n`);
  };

  pushStr(`%PDF-1.4\n%\xFF\xFF\xFF\xFF\n`);

  startObj(1);
  pushStr(`<< /Type /Catalog /Pages 2 0 R >>\n`);
  endObj();

  startObj(2);
  pushStr(`<< /Type /Pages /Kids [3 0 R] /Count 1 >>\n`);
  endObj();

  startObj(3);
  pushStr(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\n`);
  endObj();

  startObj(4);
  pushStr(`<< /Type /XObject /Subtype /Image /Width ${imgWidth} /Height ${imgHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`);
  pushBytes(jpegBytes);
  pushStr(`\nendstream\n`);
  endObj();

  const contentStream = `q\n595.28 0 0 841.89 0 0 cm\n/Im0 Do\nQ\n`;
  const contentBytes = encoder.encode(contentStream);
  startObj(5);
  pushStr(`<< /Length ${contentBytes.length} >>\nstream\n`);
  pushBytes(contentBytes);
  pushStr(`\nendstream\n`);
  endObj();

  const xrefOffset = currentOffset;
  pushStr(`xref\n0 6\n0000000000 65535 f \n`);
  for (let i = 1; i <= 5; i++) {
    const off = String(offsets[i] || 0).padStart(10, '0');
    pushStr(`${off} 00000 n \n`);
  }

  pushStr(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`);

  const totalLength = chunks.reduce((acc, c) => acc + c.length, 0);
  const pdfBytes = new Uint8Array(totalLength);
  let pos = 0;
  for (const chunk of chunks) {
    pdfBytes.set(chunk, pos);
    pos += chunk.length;
  }
  return pdfBytes;
}

export function downloadPayslipPdf(p: any, staffMember?: any, schoolProfile?: any): void {
  const d = resolvePayslipData(p, staffMember, schoolProfile);

  const width = 1240;
  const height = 1754;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const fontSans = `Arial, Helvetica, sans-serif`;

  // Background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  const marginX = 80;
  const marginY = 80;
  const contentW = width - marginX * 2;
  const contentH = height - marginY * 2;

  // Outer border
  ctx.strokeStyle = '#777777';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(marginX, marginY, contentW, contentH);

  let curY = marginY;

  // Header Box
  const headerHeight = 160;
  ctx.fillStyle = '#007b83';
  ctx.font = `bold 26px ${fontSans}`;
  ctx.textAlign = 'center';
  ctx.fillText(d.companyName.toUpperCase(), marginX + contentW / 2, curY + 45);

  ctx.fillStyle = '#222222';
  ctx.font = `normal 16px ${fontSans}`;
  ctx.fillText(d.companyAddress, marginX + contentW / 2, curY + 78);

  ctx.fillStyle = '#000000';
  ctx.font = `bold 20px ${fontSans}`;
  ctx.fillText(d.monthYearTitle, marginX + contentW / 2, curY + 122);

  curY += headerHeight;
  ctx.strokeStyle = '#777777';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(marginX, curY);
  ctx.lineTo(marginX + contentW, curY);
  ctx.stroke();

  // Employee Name Row
  const nameRowH = 45;
  ctx.fillStyle = '#000000';
  ctx.font = `bold 19px ${fontSans}`;
  ctx.textAlign = 'left';
  ctx.fillText('Employee Name: ', marginX + 25, curY + 30);
  const lblWidth = ctx.measureText('Employee Name: ').width;
  ctx.font = `normal 19px ${fontSans}`;
  ctx.fillText(d.employeeName, marginX + 25 + lblWidth, curY + 30);

  curY += nameRowH;
  ctx.beginPath();
  ctx.moveTo(marginX, curY);
  ctx.lineTo(marginX + contentW, curY);
  ctx.stroke();

  // Employee Details Grid (7 Rows - Matching Reference)
  const detailRows = [
    { l1: 'Employee Code', v1: d.employeeCode, l2: 'Bank A/C Number', v2: d.bankAccountNumber },
    { l1: 'Designation', v1: d.designation, l2: 'Bank Name', v2: d.bankName },
    { l1: 'Department', v1: d.department, l2: 'UAN Number', v2: d.uanNumber },
    { l1: 'Date of Joining', v1: d.dateOfJoining, l2: 'PF A/C Number', v2: d.pfAccountNumber },
    { l1: 'PAN Card', v1: d.panCard, l2: 'Total Working Days', v2: String(d.totalWorkingDays) },
    { l1: 'Work location', v1: d.workLocation, l2: 'LOP Days', v2: String(d.lopDays) },
    { l1: 'Gender', v1: d.gender, l2: 'Paid Days', v2: String(d.paidDays) },
  ];

  const rowH = 34;
  const col1W = contentW * 0.20;
  const col2W = contentW * 0.30;
  const col3W = contentW * 0.20;
  const col4W = contentW * 0.30;
  const midX = marginX + contentW * 0.5;

  detailRows.forEach((r, idx) => {
    const yRow = curY + idx * rowH;

    // Texts (No horizontal dividing lines, matches user reference)
    ctx.textAlign = 'left';
    ctx.fillStyle = '#000000';
    ctx.font = `normal 16px ${fontSans}`;
    ctx.fillText(r.l1, marginX + 20, yRow + 23);

    ctx.fillStyle = '#000000';
    ctx.font = `normal 16px ${fontSans}`;
    ctx.fillText(r.v1, marginX + col1W + 15, yRow + 23);

    ctx.fillStyle = '#000000';
    ctx.font = `normal 16px ${fontSans}`;
    ctx.fillText(r.l2, midX + 20, yRow + 23);

    ctx.fillStyle = '#000000';
    ctx.font = `normal 16px ${fontSans}`;
    ctx.fillText(r.v2, midX + col3W + 15, yRow + 23);
  });

  // Vertical divider down 50% between Left and Right info
  ctx.strokeStyle = '#777777';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(midX, curY);
  ctx.lineTo(midX, curY + detailRows.length * rowH);
  ctx.stroke();

  curY += detailRows.length * rowH;
  // Border below info table
  ctx.beginPath();
  ctx.moveTo(marginX, curY);
  ctx.lineTo(marginX + contentW, curY);
  ctx.stroke();

  // Salary Table Header
  const thH = 46;
  ctx.fillStyle = '#111827';
  ctx.font = `bold 18px ${fontSans}`;
  ctx.textAlign = 'center';
  ctx.fillText('EARNINGS', marginX + contentW * 0.16, curY + 30);
  ctx.fillText('AMOUNT', marginX + contentW * 0.41, curY + 30);
  ctx.fillText('DEDUCTIONS', marginX + contentW * 0.66, curY + 30);
  ctx.fillText('AMOUNT', marginX + contentW * 0.91, curY + 30);

  curY += thH;
  ctx.beginPath();
  ctx.moveTo(marginX, curY);
  ctx.lineTo(marginX + contentW, curY);
  ctx.stroke();

  // Salary Items Rows
  const maxRows = Math.max(d.earnings.length, d.deductions.length, 5);
  const salaryRowH = 38;

  for (let i = 0; i < maxRows; i++) {
    const yItem = curY + i * salaryRowH;
    const earn = d.earnings[i];
    const ded = d.deductions[i];

    if (earn) {
      ctx.textAlign = 'left';
      ctx.fillStyle = '#111827';
      ctx.font = `normal 17px ${fontSans}`;
      ctx.fillText(earn.name, marginX + 20, yItem + 25);

      ctx.textAlign = 'right';
      ctx.font = `600 17px ${fontSans}`;
      ctx.fillText(formatNum(earn.amount), midX - 25, yItem + 25);
    }

    if (ded) {
      ctx.textAlign = 'left';
      ctx.fillStyle = '#111827';
      ctx.font = `normal 17px ${fontSans}`;
      ctx.fillText(ded.name, midX + 20, yItem + 25);

      ctx.textAlign = 'right';
      ctx.font = `600 17px ${fontSans}`;
      ctx.fillText(formatNum(ded.amount), marginX + contentW - 25, yItem + 25);
    }
  }

  // Vertical divider through items
  ctx.beginPath();
  ctx.moveTo(midX, curY - thH);
  ctx.lineTo(midX, curY + maxRows * salaryRowH);
  ctx.stroke();

  curY += maxRows * salaryRowH;

  // Total Row
  const totRowH = 44;
  ctx.beginPath();
  ctx.moveTo(marginX, curY);
  ctx.lineTo(marginX + contentW, curY);
  ctx.stroke();

  ctx.fillStyle = '#111827';
  ctx.font = `bold 18px ${fontSans}`;
  ctx.textAlign = 'left';
  ctx.fillText('TOTAL EARNINGS', marginX + 20, curY + 28);
  ctx.textAlign = 'right';
  ctx.fillText(formatNum(d.totalEarnings), midX - 25, curY + 28);

  ctx.textAlign = 'left';
  ctx.fillText('TOTAL DEDUCTIONS', midX + 20, curY + 28);
  ctx.textAlign = 'right';
  ctx.fillText(formatNum(d.totalDeductions), marginX + contentW - 25, curY + 28);

  // Vertical divider in total row
  ctx.beginPath();
  ctx.moveTo(midX, curY);
  ctx.lineTo(midX, curY + totRowH);
  ctx.stroke();

  curY += totRowH;
  ctx.beginPath();
  ctx.moveTo(marginX, curY);
  ctx.lineTo(marginX + contentW, curY);
  ctx.stroke();

  // Net Salary Row
  const netRowH = 44;
  ctx.textAlign = 'left';
  ctx.fillText('NET SALARY', marginX + 20, curY + 28);
  ctx.textAlign = 'right';
  ctx.fillText(formatNum(d.netSalary), marginX + contentW - 25, curY + 28);

  curY += netRowH;
  ctx.beginPath();
  ctx.moveTo(marginX, curY);
  ctx.lineTo(marginX + contentW, curY);
  ctx.stroke();

  // In Words Row
  const wordsRowH = 48;
  ctx.textAlign = 'left';
  ctx.font = `bold 17px ${fontSans}`;
  ctx.fillText('IN WORDS', marginX + 20, curY + 30);
  ctx.font = `normal 17px ${fontSans}`;
  ctx.fillText(d.inWords, marginX + 160, curY + 30);

  // Disclaimer below box
  ctx.textAlign = 'center';
  ctx.fillStyle = '#4b5563';
  ctx.font = `italic 15px ${fontSans}`;
  ctx.fillText('*This is a system generated payslip and does not require signature.', marginX + contentW / 2, marginY + contentH + 35);

  // Export to PDF Blob & trigger download
  try {
    const jpegDataUrl = canvas.toDataURL('image/jpeg', 0.95);
    const jpegBytes = dataUrlToUint8Array(jpegDataUrl);
    const pdfBytes = buildPdfFromJpeg(jpegBytes, width, height);

    const cleanEmp = d.employeeName.replace(/[^a-zA-Z0-9]/g, '_');
    const cleanPeriod = d.monthYearTitle.replace('PAY_SLIP_FOR_THE_MONTH_OF_', '').replace(/[^a-zA-Z0-9]/g, '_');
    const filename = `Payslip_${cleanEmp}_${cleanPeriod}.pdf`;

    const blob = new Blob([pdfBytes.buffer as ArrayBuffer], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  } catch (err) {
    console.error('Canvas PDF generation failed, triggering print fallback:', err);
    printPayslip(p, staffMember, schoolProfile);
  }
}
