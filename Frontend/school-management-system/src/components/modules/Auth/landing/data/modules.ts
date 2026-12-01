import {
  GraduationCap,
  Users,
  UserCheck,
  BookOpen,
  Award,
  IndianRupee,
  CalendarCheck,
  Bus,
  Home,
  Shirt,
  Package,
  BarChart3,
  Clock,
  Library,
  type LucideIcon,
} from 'lucide-react';

export interface ModuleInfo {
  id: string;
  name: string;
  shortName: string;
  description: string;
  features: string[];
  icon: LucideIcon;
  color: string;       // Tailwind-compatible accent
  gradient: string;    // CSS gradient for backgrounds
  glowColor: string;   // For 3D glow effects
  route: string;       // Real app route
  connections: string[];  // IDs of related modules
  category: 'academic' | 'administrative' | 'financial' | 'campus';
}

export const MODULES: ModuleInfo[] = [
  {
    id: 'admissions',
    name: 'Admissions',
    shortName: 'ADM',
    description: 'End-to-end admission lifecycle from enquiry to enrollment with automated workflows.',
    features: [
      'Online application forms with document upload',
      'Enquiry tracking and follow-up management',
      'Automated admission number generation',
      'Bulk import and class allocation',
    ],
    icon: GraduationCap,
    color: '#10b981',
    gradient: 'linear-gradient(135deg, #10b981, #059669)',
    glowColor: '#10b981',
    route: 'admissions',
    connections: ['students', 'finance'],
    category: 'administrative',
  },
  {
    id: 'students',
    name: 'Student Management',
    shortName: 'STU',
    description: 'Complete student lifecycle management from enrollment through graduation and alumni.',
    features: [
      'Comprehensive student profiles with documents',
      'Promotion and section transfers',
      'Transfer certificates and bonafide generation',
      'Alumni tracking and records',
    ],
    icon: Users,
    color: '#3b82f6',
    gradient: 'linear-gradient(135deg, #3b82f6, #2563eb)',
    glowColor: '#3b82f6',
    route: 'students',
    connections: ['admissions', 'attendance', 'academics', 'examination', 'hostel'],
    category: 'administrative',
  },
  {
    id: 'staff',
    name: 'Faculty & Staff',
    shortName: 'FAC',
    description: 'Human resource management for teaching and non-teaching staff with full HR workflows.',
    features: [
      'Staff profiles with qualification tracking',
      'Leave management and approval workflows',
      'Staff attendance and biometric integration',
      'Letters, requests and document generation',
    ],
    icon: UserCheck,
    color: '#087bae',
    gradient: 'linear-gradient(135deg, #087bae, #075b86)',
    glowColor: '#087bae',
    route: 'staff',
    connections: ['payroll', 'attendance', 'academics'],
    category: 'administrative',
  },
  {
    id: 'attendance',
    name: 'Attendance',
    shortName: 'ATT',
    description: 'Real-time attendance tracking for students and staff with automated alerts.',
    features: [
      'Daily mark-wise attendance recording',
      'Automated absentee SMS alerts to parents',
      'Monthly attendance reports and analytics',
      'Staff and driver attendance tracking',
    ],
    icon: CalendarCheck,
    color: '#06b6d4',
    gradient: 'linear-gradient(135deg, #06b6d4, #0891b2)',
    glowColor: '#06b6d4',
    route: 'attendance',
    connections: ['students', 'staff', 'hostel'],
    category: 'academic',
  },
  {
    id: 'academics',
    name: 'Academic Management',
    shortName: 'ACA',
    description: 'Class structures, subject mapping, timetable generation and academic year configuration.',
    features: [
      'Class and section management',
      'Subject-teacher mapping',
      'Dynamic timetable generation',
      'Academic year and term configuration',
    ],
    icon: BookOpen,
    color: '#0ea5e9',
    gradient: 'linear-gradient(135deg, #0ea5e9, #0284c7)',
    glowColor: '#0ea5e9',
    route: 'academics',
    connections: ['students', 'staff', 'examination', 'timetable'],
    category: 'academic',
  },
  {
    id: 'examination',
    name: 'Examinations',
    shortName: 'EXM',
    description: 'Complete examination lifecycle with marks entry, grade computation and report cards.',
    features: [
      'Exam schedule and datesheet creation',
      'Online marks entry by subject teachers',
      'Automated grade and rank calculation',
      'Digital report card generation',
    ],
    icon: Award,
    color: '#18bcef',
    gradient: 'linear-gradient(135deg, #087bae, #18bcef)',
    glowColor: '#18bcef',
    route: 'examination',
    connections: ['academics', 'students'],
    category: 'academic',
  },
  {
    id: 'finance',
    name: 'Finance',
    shortName: 'FIN',
    description: 'Fee collection, receipt management, concessions, refunds and comprehensive financial ledgers.',
    features: [
      'Fee structure and installment plans',
      'Online and offline payment collection',
      'Automated receipt generation',
      'Concession, scholarship and refund tracking',
    ],
    icon: IndianRupee,
    color: '#f59e0b',
    gradient: 'linear-gradient(135deg, #f59e0b, #d97706)',
    glowColor: '#f59e0b',
    route: 'fees',
    connections: ['students', 'payroll', 'admissions'],
    category: 'financial',
  },
  {
    id: 'payroll',
    name: 'Payroll',
    shortName: 'PAY',
    description: 'Staff salary processing, payslip generation and statutory compliance management.',
    features: [
      'Salary structure and component configuration',
      'Monthly payroll processing',
      'Digital payslip generation',
      'Tax and deduction management',
    ],
    icon: IndianRupee,
    color: '#ef4444',
    gradient: 'linear-gradient(135deg, #ef4444, #dc2626)',
    glowColor: '#ef4444',
    route: 'staff-payroll',
    connections: ['staff', 'finance'],
    category: 'financial',
  },
  {
    id: 'transport',
    name: 'Transport',
    shortName: 'TRN',
    description: 'Vehicle fleet management, route planning, GPS tracking and driver coordination.',
    features: [
      'Route and stop point management',
      'Vehicle and driver assignment',
      'Live GPS bus tracking for parents',
      'Transport fee integration',
    ],
    icon: Bus,
    color: '#0284c7',
    gradient: 'linear-gradient(135deg, #0284c7, #087bae)',
    glowColor: '#0284c7',
    route: 'transport',
    connections: ['students', 'staff', 'finance'],
    category: 'campus',
  },
  {
    id: 'hostel',
    name: 'Hostel',
    shortName: 'HST',
    description: 'Hostel block management, room allocation, outpass authorization and warden operations.',
    features: [
      'Block and room configuration',
      'Student room allocation and transfers',
      'Digital outpass and leave authorization',
      'Hostel attendance and warden check-ins',
    ],
    icon: Home,
    color: '#06283d',
    gradient: 'linear-gradient(135deg, #06283d, #087bae)',
    glowColor: '#087bae',
    route: 'hostel',
    connections: ['students', 'attendance', 'finance'],
    category: 'campus',
  },
  {
    id: 'uniform',
    name: 'Uniform',
    shortName: 'UNI',
    description: 'Uniform inventory, size tracking, distribution and order management.',
    features: [
      'Uniform item and size catalog',
      'Student uniform allocation',
      'Stock and inventory tracking',
      'Order and distribution management',
    ],
    icon: Shirt,
    color: '#14b8a6',
    gradient: 'linear-gradient(135deg, #14b8a6, #0d9488)',
    glowColor: '#14b8a6',
    route: 'uniforms',
    connections: ['students', 'inventory'],
    category: 'campus',
  },
  {
    id: 'inventory',
    name: 'Inventory',
    shortName: 'INV',
    description: 'School asset and consumable inventory tracking with procurement workflows.',
    features: [
      'Item categorization and cataloging',
      'Stock level monitoring',
      'Purchase order management',
      'Asset depreciation tracking',
    ],
    icon: Package,
    color: '#78716c',
    gradient: 'linear-gradient(135deg, #78716c, #57534e)',
    glowColor: '#78716c',
    route: 'inventory',
    connections: ['uniform', 'finance'],
    category: 'administrative',
  },
  {
    id: 'reports',
    name: 'Reports',
    shortName: 'RPT',
    description: 'Cross-module analytics, exportable reports and data-driven school insights.',
    features: [
      'Student and staff analytics dashboards',
      'Fee collection and outstanding reports',
      'Attendance trend analysis',
      'Excel and PDF export capabilities',
    ],
    icon: BarChart3,
    color: '#f97316',
    gradient: 'linear-gradient(135deg, #f97316, #ea580c)',
    glowColor: '#f97316',
    route: 'reports',
    connections: ['students', 'finance', 'attendance', 'examination'],
    category: 'administrative',
  },
];

export const MODULE_CATEGORIES = [
  { id: 'academic', label: 'Academic', color: '#087bae' },
  { id: 'administrative', label: 'Administrative', color: '#18bcef' },
  { id: 'financial', label: 'Financial', color: '#f59e0b' },
  { id: 'campus', label: 'Campus', color: '#10b981' },
] as const;

export const getModuleById = (id: string): ModuleInfo | undefined =>
  MODULES.find(m => m.id === id);

export const getModulesByCategory = (category: ModuleInfo['category']): ModuleInfo[] =>
  MODULES.filter(m => m.category === category);

export const getConnectedModules = (id: string): ModuleInfo[] => {
  const mod = getModuleById(id);
  if (!mod) return [];
  return mod.connections.map(cid => getModuleById(cid)).filter(Boolean) as ModuleInfo[];
};
