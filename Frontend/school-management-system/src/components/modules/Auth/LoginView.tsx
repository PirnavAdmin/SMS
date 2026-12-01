import React, { useState, useEffect, useRef, Suspense, lazy } from 'react';
import {
  Lock,
  Mail,
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  GraduationCap,
  Eye,
  EyeOff,
  ArrowLeft,
  ShieldCheck,
  User as UserIcon,
  Phone,
  Users,
} from 'lucide-react';
import loginCampusBg from '../../../assets/login-campus-bg.jpg';

const LoginEduScene = lazy(() =>
  import('./landing/three/LoginEduScene').then((m) => ({ default: m.LoginEduScene })),
);
import { useAuth } from '../../../context/AuthContext';
import { useToast } from '../../../context/ToastContext';
import { fetchSchoolSettingsApi } from '../../../api/settings';
import { getSuperAdminSetupStatusApi, setupInitialSuperAdminApi, fetchCompanyProfileApi } from '../../../api/superadmin';
import { useTenant } from '../../../context/TenantContext';
import { applySchoolBranding } from '../../../utils/brandingUtils';
import { resolveMediaUrl } from '../../../utils/mediaUtils';

interface LoginViewProps {
  onBack?: () => void;
  initialRole?: string;
}

export const LoginView: React.FC<LoginViewProps> = ({ onBack, initialRole }) => {
  const { login, sendOtp, verifyOtp, resetPasswordWithOtp } = useAuth();
  const { addToast } = useToast();
  const { tenant } = useTenant();

  // Dynamic Logo & Profile resolution with strict SuperAdmin vs School Admin isolation
  const isSuperAdminLogin = initialRole === 'Super Admin';

  const [superAdminBranding, setSuperAdminBranding] = useState<{
    logoUrl: string;
    companyName: string;
    tagline: string;
    address: string;
    supportEmail: string;
    supportPhone: string;
    websiteUrl: string;
  }>({
    logoUrl: '',
    companyName: '',
    tagline: '',
    address: '',
    supportEmail: '',
    supportPhone: '',
    websiteUrl: '',
  });

  const getTenantLogo = () => {
    return localStorage.getItem('tenant_school_logo') || localStorage.getItem('school_logo') || '';
  };

  const [brandingLoaded, setBrandingLoaded] = useState(false);

  const [schoolProfile, setSchoolProfile] = useState<{
    schoolName: string;
    logoUrl: string;
    tagline: string;
    address: string;
    phone: string;
    email: string;
    website: string;
    boardType: string;
    principalName: string;
  }>(() => {
    let savedProfile: any = null;
    try {
      const raw = localStorage.getItem('edu_db_profile') || localStorage.getItem('profile');
      if (raw) savedProfile = JSON.parse(raw);
    } catch {}

    const localLogo = getTenantLogo();
    const tLogo = tenant?.logoUrl || '';
    const cleanTLogo = !tLogo.includes('pirnav-school-logo') ? tLogo : '';

    return {
      schoolName: savedProfile?.name || savedProfile?.schoolName || localStorage.getItem('school_name') || tenant?.companyName || '',
      logoUrl: savedProfile?.logoUrl || localLogo || cleanTLogo || '',
      tagline: savedProfile?.tagline || localStorage.getItem('school_tagline') || '',
      address: savedProfile?.address || localStorage.getItem('school_address') || '',
      phone: savedProfile?.phone || localStorage.getItem('school_phone') || '',
      email: savedProfile?.email || localStorage.getItem('school_email') || '',
      website: savedProfile?.website || localStorage.getItem('school_website') || '',
      boardType: savedProfile?.boardType || '',
      principalName: savedProfile?.principalName || '',
    };
  });

  // 1. Fetch Super Admin profile when logging in as Super Admin
  useEffect(() => {
    if (isSuperAdminLogin) {
      let active = true;
      fetchCompanyProfileApi()
        .then(p => {
          if (p && active) {
            setSuperAdminBranding({
              logoUrl: p.logoUrl || '',
              companyName: p.companyName || '',
              tagline: p.tagline || '',
              address: p.address || '',
              supportEmail: p.supportEmail || '',
              supportPhone: p.supportPhone || '',
              websiteUrl: p.websiteUrl || '',
            });
          }
        })
        .catch(() => {})
        .finally(() => {
          if (active) setBrandingLoaded(true);
        });
      return () => {
        active = false;
      };
    }
  }, [isSuperAdminLogin]);

  // 2. Fetch School Profile (when School Admin edits profile, this syncs live from DB & events)
  useEffect(() => {
    if (isSuperAdminLogin) return;
    let isMounted = true;

    const loadBranding = async () => {
      try {
        const res: any = await fetchSchoolSettingsApi();
        const data = res?.data || res;
        if (data && isMounted) {
          const sName = data.schoolName || data.SchoolName || data.name || data.Name || '';
          const sLogo = data.logoUrl || data.LogoUrl || '';
          const sTagline = data.tagline || data.Tagline || '';
          const sAddress = data.address || data.Address || '';
          const sPhone = data.phone || data.Phone || '';
          const sEmail = data.email || data.Email || '';
          const sWebsite = data.website || data.Website || '';
          const sBoardType = data.boardType || data.BoardType || '';
          const sPrincipal = data.principalName || data.PrincipalName || '';

          setSchoolProfile({
            schoolName: sName,
            logoUrl: sLogo,
            tagline: sTagline,
            address: sAddress,
            phone: sPhone,
            email: sEmail,
            website: sWebsite,
            boardType: sBoardType,
            principalName: sPrincipal,
          });

          applySchoolBranding(sName, sLogo);
        }
      } catch {
        try {
          const raw = localStorage.getItem('edu_db_profile') || localStorage.getItem('profile');
          if (raw && isMounted) {
            const parsed = JSON.parse(raw);
            setSchoolProfile(prev => ({
              ...prev,
              schoolName: parsed.name || parsed.schoolName || prev.schoolName,
              logoUrl: parsed.logoUrl ?? prev.logoUrl,
              tagline: parsed.tagline || prev.tagline,
              address: parsed.address || prev.address,
              phone: parsed.phone || prev.phone,
              email: parsed.email || prev.email,
              website: parsed.website || prev.website,
              boardType: parsed.boardType || prev.boardType,
            }));
          }
        } catch {}
      } finally {
        if (isMounted) setBrandingLoaded(true);
      }
    };

    loadBranding();

    const updateProfile = () => {
      loadBranding();
    };

    window.addEventListener('school_branding_updated', updateProfile);
    window.addEventListener('school_profile_updated', updateProfile);
    window.addEventListener('storage', updateProfile);

    return () => {
      isMounted = false;
      window.removeEventListener('school_branding_updated', updateProfile);
      window.removeEventListener('school_profile_updated', updateProfile);
      window.removeEventListener('storage', updateProfile);
    };
  }, [isSuperAdminLogin, tenant?.logoUrl, tenant?.companyName]);

  // Prioritize dynamic School / Organization Branding from DB without hardcoded defaults
  const tenantCustomLogo = tenant?.logoUrl && !tenant.logoUrl.includes('pirnav-school-logo') ? tenant.logoUrl : '';
  const effectiveLogo = isSuperAdminLogin
    ? superAdminBranding.logoUrl
    : (schoolProfile.logoUrl || (!brandingLoaded ? tenantCustomLogo : ''));

  const effectiveName = isSuperAdminLogin
    ? (superAdminBranding.companyName || (brandingLoaded ? 'Super Admin Portal' : ''))
    : (schoolProfile.schoolName || tenant?.companyName || (brandingLoaded ? 'School Portal' : ''));

  const [rememberMe, setRememberMe] = useState<boolean>(() => {
    try {
      return localStorage.getItem('remember_me') === 'true';
    } catch {
      return false;
    }
  });
  const [identifier, setIdentifier] = useState<string>(() => {
    try {
      if (localStorage.getItem('remember_me') === 'true') {
        return localStorage.getItem('remember_me_identifier') || '';
      }
    } catch {}
    return '';
  });
  const [password, setPassword] = useState<string>(() => {
    try {
      if (localStorage.getItem('remember_me') === 'true') {
        return localStorage.getItem('remember_me_password') || '';
      }
    } catch {}
    return '';
  });
  const [showPassword, setShowPassword] = useState(false);

  const [identifierTouched, setIdentifierTouched] = useState(false);
  const [passwordTouched, setPasswordTouched] = useState(false);
  const [loginSubmitted, setLoginSubmitted] = useState(false);

  // Re-hydrate remembered credentials on mount
  useEffect(() => {
    try {
      const isRemembered = localStorage.getItem('remember_me') === 'true';
      if (isRemembered) {
        setRememberMe(true);
        const savedId = localStorage.getItem('remember_me_identifier') || '';
        const savedPw = localStorage.getItem('remember_me_password') || '';
        if (savedId) setIdentifier(savedId);
        if (savedPw) setPassword(savedPw);
      }
    } catch {}
  }, []);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Modes: 'login' | 'forgot' | 'verify-otp' | 'reset-password' | 'setup-superadmin'
  const [mode, setMode] = useState<'login' | 'forgot' | 'verify-otp' | 'reset-password' | 'setup-superadmin'>('login');
  const [isSetupRequired, setIsSetupRequired] = useState(false);

  // Setup form state
  const [saSetupForm, setSaSetupForm] = useState({
    fullName: '',
    email: '',
    mobileNumber: '',
    password: '',
    confirmPassword: ''
  });
  const [showSaPassword, setShowSaPassword] = useState(false);
  const [showSaConfirmPassword, setShowSaConfirmPassword] = useState(false);

  // Only check setup status if explicitly navigating to setup mode (not on standard login mount)
  useEffect(() => {
    if (typeof window !== 'undefined' && (window.location.hash === '#setup' || window.location.hash === '#setup-superadmin')) {
      let isMounted = true;
      getSuperAdminSetupStatusApi()
        .then(res => {
          if (!isMounted) return;
          if (!res.isConfigured || res.superAdminCount === 0) {
            setIsSetupRequired(true);
            setMode('setup-superadmin');
          }
        })
        .catch(() => {});

      return () => { isMounted = false; };
    }
  }, []);

  const [forgotIdentifier, setForgotIdentifier] = useState('');
  const [forgotIdentifierTouched, setForgotIdentifierTouched] = useState(false);
  const [forgotSubmitted, setForgotSubmitted] = useState(false);

  const [otp, setOtp] = useState('');
  const [otpTouched, setOtpTouched] = useState(false);
  const [otpSubmitted, setOtpSubmitted] = useState(false);

  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [newPasswordTouched, setNewPasswordTouched] = useState(false);
  const [confirmNewPasswordTouched, setConfirmNewPasswordTouched] = useState(false);
  const [resetSubmitted, setResetSubmitted] = useState(false);

  // Floating Starlight Particles Configuration (Sky & Cyan Theme)
  const starlightParticles = [
    { left: '6%', delay: '0s', duration: '11s', size: 4 },
    { left: '14%', delay: '2.5s', duration: '13s', size: 5 },
    { left: '24%', delay: '4s', duration: '9s', size: 3 },
    { left: '34%', delay: '1s', duration: '14s', size: 6 },
    { left: '44%', delay: '5.5s', duration: '10s', size: 4 },
    { left: '54%', delay: '3s', duration: '12s', size: 5 },
    { left: '64%', delay: '0.5s', duration: '15s', size: 3 },
    { left: '74%', delay: '4.5s', duration: '11s', size: 5 },
    { left: '84%', delay: '2s', duration: '13s', size: 4 },
    { left: '94%', delay: '1.5s', duration: '9.5s', size: 3 },
    { left: '18%', delay: '6s', duration: '14s', size: 4 },
    { left: '50%', delay: '7s', duration: '10.5s', size: 5 },
    { left: '78%', delay: '6.5s', duration: '12.5s', size: 4 },
    { left: '88%', delay: '8s', duration: '11s', size: 3 }
  ];

  // Listen for session expiration events
  useEffect(() => {
    try {
      const isTimeout = localStorage.getItem('session_timeout_occurred');
      if (isTimeout) {
        localStorage.removeItem('session_timeout_occurred');
        setError('Your session has expired. Please sign in again to continue.');
      }
    } catch {}

    const handleSessionExpired = () => {
      setError('Your session has expired. Please sign in again to continue.');
    };
    window.addEventListener('session_expired', handleSessionExpired);
    return () => window.removeEventListener('session_expired', handleSessionExpired);
  }, []);

  const handleRememberMeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const isChecked = e.target.checked;
    setRememberMe(isChecked);
    try {
      if (isChecked) {
        localStorage.setItem('remember_me', 'true');
        if (identifier.trim()) {
          localStorage.setItem('remember_me_identifier', identifier.trim());
        }
        if (password) {
          localStorage.setItem('remember_me_password', password);
        }
      } else {
        localStorage.removeItem('remember_me');
        localStorage.removeItem('remember_me_identifier');
        localStorage.removeItem('remember_me_password');
      }
    } catch {}
  };

  const handleIdentifierChange = (value: string) => {
    setIdentifier(value);
    if (error) setError('');
    if (rememberMe) {
      try {
        localStorage.setItem('remember_me_identifier', value.trim());
      } catch {}
    }
  };

  const handlePasswordChange = (value: string) => {
    setPassword(value);
    if (error) setError('');
    if (rememberMe) {
      try {
        localStorage.setItem('remember_me_password', value);
      } catch {}
    }
  };

  // Validation helpers
  const getIdentifierError = () => {
    const clean = identifier.trim();
    if (!clean) {
      return (identifierTouched || loginSubmitted)
        ? (initialRole === 'Super Admin' ? 'Super Admin email or username is required' : 'Email, mobile number or Student ID is required')
        : '';
    }

    if (!(identifierTouched || loginSubmitted)) {
      return '';
    }

    // 1. Super Admin Validation
    if (initialRole === 'Super Admin') {
      if (clean.includes('@')) {
        const emailPattern = /^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/;
        if (!emailPattern.test(clean)) {
          return 'Please enter a valid email address';
        }
        return '';
      }
      const usernamePattern = /^[a-zA-Z0-9_\-]{3,20}$/;
      if (!usernamePattern.test(clean)) {
        return 'Please enter a valid email address or username (3-20 characters)';
      }
      return '';
    }

    // 2. Email Address Format Validation
    if (clean.includes('@')) {
      const emailPattern = /^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/;
      if (!emailPattern.test(clean)) {
        return 'Please enter a valid email address';
      }
      return '';
    }

    // 3. Mobile / Phone Number Format Validation (digits with optional +, spaces, dashes, parentheses)
    const isPhoneLike = /^(\+)?[0-9\s\-()]+$/.test(clean);
    if (isPhoneLike) {
      const digits = clean.replace(/\D/g, '');
      if (digits.length < 10) {
        return 'Mobile number must be at least 10 digits';
      }
      if (digits.length > 15) {
        return 'Mobile number cannot exceed 15 digits';
      }
      return '';
    }

    // 4. Student ID / Admission Number / Username Format Validation
    // Valid formats:
    // - Between 3 and 20 characters
    // - Starts with alphanumeric, can contain standard separators (-, /, _, .)
    // - Rejects random long character strings or invalid symbols
    const idPattern = /^[a-zA-Z0-9][a-zA-Z0-9_\-\.\/]{1,19}$/;
    if (!idPattern.test(clean)) {
      return 'Invalid format. Please enter a valid email, mobile number, or Student ID';
    }

    // If string is purely alphabetic without digits or standard ID delimiters and longer than 12 characters,
    // it does not conform to a valid username or student ID
    const hasDigitsOrSeparators = /[0-9_\-\.\/]/.test(clean);
    if (!hasDigitsOrSeparators && clean.length > 12) {
      return 'Invalid format. Please enter a valid email, mobile number, or Student ID';
    }

    return '';
  };

  const getPasswordError = () => {
    if (!password) {
      return (passwordTouched || loginSubmitted) ? 'Password is required' : '';
    }
    if (password.length < 4 && (passwordTouched || loginSubmitted)) {
      return 'Password must be at least 4 characters';
    }
    return '';
  };

  const getForgotIdentifierError = () => {
    const clean = forgotIdentifier.trim();
    if (!clean) {
      return (forgotIdentifierTouched || forgotSubmitted) ? 'Email or mobile number is required' : '';
    }
    if (!(forgotIdentifierTouched || forgotSubmitted)) {
      return '';
    }
    if (clean.includes('@')) {
      const emailPattern = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
      if (!emailPattern.test(clean)) {
        return 'Please enter a valid email address';
      }
      return '';
    }
    const isPhoneLike = /^(\+)?[0-9\s\-()]+$/.test(clean);
    if (isPhoneLike) {
      const digits = clean.replace(/\D/g, '');
      if (digits.length < 10) {
        return 'Mobile number must be at least 10 digits';
      }
      if (digits.length > 15) {
        return 'Mobile number cannot exceed 15 digits';
      }
      return '';
    }
    return 'Please enter a valid email address or 10-digit mobile number';
  };

  const handleLoginSubmit = async (e: React.SyntheticEvent) => {
    e.preventDefault();
    setLoginSubmitted(true);

    const idErr = getIdentifierError();
    const pwErr = getPasswordError();
    if (idErr || pwErr || !identifier.trim() || !password) {
      return;
    }

    if (rememberMe) {
      try {
        localStorage.setItem('remember_me', 'true');
        localStorage.setItem('remember_me_identifier', identifier.trim());
        localStorage.setItem('remember_me_password', password);
      } catch {}
    } else {
      try {
        localStorage.removeItem('remember_me');
        localStorage.removeItem('remember_me_identifier');
        localStorage.removeItem('remember_me_password');
      } catch {}
    }

    setError('');
    setLoading(true);
    try {
      await login(identifier.trim(), password, initialRole as any);
      addToast('success', 'Authentication Successful', `Welcome back to ${effectiveName || 'the portal'}!`);
    } catch (err: any) {
      const errorMessage = err?.message || '';
      if (errorMessage.includes('502') || errorMessage.includes('503') || errorMessage.includes('Failed to fetch') || errorMessage.includes('NetworkError')) {
        setError('Server unreachable. Please try again.');
      } else if (errorMessage.toLowerCase().includes('password') || errorMessage.toLowerCase().includes('credential') || errorMessage.toLowerCase().includes('user not found')) {
        setError('Invalid email/phone or password');
      } else if (errorMessage.toLowerCase().includes('inactive') || errorMessage.toLowerCase().includes('disabled')) {
        setError('Account is inactive. Contact admin.');
      } else {
        setError(errorMessage || 'Sign in failed');
      }
      setLoading(false);
    }
  };

  const handleSetupSuperAdminSubmit = async (e: React.SyntheticEvent) => {
    e.preventDefault();
    if (!saSetupForm.fullName.trim() || !saSetupForm.email.trim() || !saSetupForm.mobileNumber.trim() || !saSetupForm.password) {
      setError('All fields are required to create the Super Admin account.');
      return;
    }
    if (saSetupForm.password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (saSetupForm.password !== saSetupForm.confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setError('');
    setLoading(true);
    try {
      await setupInitialSuperAdminApi({
        fullName: saSetupForm.fullName.trim(),
        email: saSetupForm.email.trim(),
        mobileNumber: saSetupForm.mobileNumber.trim(),
        password: saSetupForm.password
      });

      addToast('success', 'Super Admin Configured', `Account created for ${saSetupForm.fullName}!`);
      await login(saSetupForm.email.trim(), saSetupForm.password, 'Super Admin' as any);
      setIsSetupRequired(false);
    } catch (err: any) {
      setError(err?.message || 'Failed to setup Super Admin account.');
      setLoading(false);
    }
  };

  const handleForgotSubmit = async (e: React.SyntheticEvent) => {
    e.preventDefault();
    setForgotSubmitted(true);
    setForgotIdentifierTouched(true);
    const forgotErr = getForgotIdentifierError();
    if (forgotErr || !forgotIdentifier.trim()) {
      setError(forgotErr || 'Please enter a valid email or mobile number.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      await sendOtp(forgotIdentifier.trim());
      addToast('info', 'OTP Sent', `Verification code sent to ${forgotIdentifier.trim()}.`);
      setMode('verify-otp');
    } catch (err: any) {
      const msg = err?.message || 'Failed to send OTP';
      if (
        msg.toLowerCase().includes('not found') ||
        msg.toLowerCase().includes('no registered') ||
        msg.toLowerCase().includes('no account')
      ) {
        setError('No registered account found with this email or mobile number. Please check and try again.');
      } else if (
        msg.toLowerCase().includes('internal server error') ||
        msg.toLowerCase().includes('mail') ||
        msg.toLowerCase().includes('smtp') ||
        msg.toLowerCase().includes('failure sending')
      ) {
        setError('Unable to send verification email due to mail server connection error. Please try entering your registered mobile number to receive OTP via SMS, or contact administrator.');
      } else {
        setError(msg || 'Failed to send verification code. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtpSubmit = async (e: React.SyntheticEvent) => {
    e.preventDefault();
    setOtpSubmitted(true);
    setOtpTouched(true);
    if (!otp.trim()) {
      setError('Please enter the 6-digit verification code.');
      return;
    }
    if (otp.trim().length < 6) {
      setError('Verification code must be exactly 6 digits.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      await verifyOtp(forgotIdentifier.trim(), otp.trim());
      addToast('success', 'OTP Verified', 'Please set your new password.');
      setMode('reset-password');
      setError('');
    } catch (err: any) {
      const msg = err?.message || 'Invalid or expired code';
      if (
        msg.toLowerCase().includes('invalid') ||
        msg.toLowerCase().includes('incorrect') ||
        msg.toLowerCase().includes('expired')
      ) {
        setError('Incorrect or expired verification code. Please check and try again.');
      } else {
        setError(msg || 'Verification failed. Please check the code.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleResetPasswordSubmit = async (e: React.SyntheticEvent) => {
    e.preventDefault();
    setResetSubmitted(true);
    if (!newPassword || !confirmNewPassword) return;
    if (newPassword.length < 6) {
      setError('Password must be at least 6 characters');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setError('Passwords do not match');
      return;
    }
    setError('');
    setLoading(true);
    try {
      await resetPasswordWithOtp(forgotIdentifier.trim(), otp.trim(), newPassword);
      addToast('success', 'Password Reset Successful', 'You can now sign in with your new password.');
      try {
        if (localStorage.getItem('remember_me') === 'true') {
          localStorage.setItem('remember_me_identifier', forgotIdentifier.trim());
          localStorage.setItem('remember_me_password', newPassword);
          setPassword(newPassword);
        } else {
          localStorage.removeItem('remember_me_password');
        }
      } catch {}
      setMode('login');
      setOtp('');
      setNewPassword('');
      setConfirmNewPassword('');
      setForgotIdentifier('');
    } catch (err: any) {
      setError(err?.message || 'Failed to reset password');
    } finally {
      setLoading(false);
    }
  };

  const bgParallaxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (!window.matchMedia('(pointer: fine)').matches) return;

    let targetX = 0;
    let targetY = 0;
    let currentX = 0;
    let currentY = 0;
    let rafId = 0;

    const tick = () => {
      rafId = 0;
      if (document.hidden) return;
      const dx = targetX - currentX;
      const dy = targetY - currentY;
      currentX += dx * 0.12;
      currentY += dy * 0.12;
      if (bgParallaxRef.current) {
        bgParallaxRef.current.style.transform = `translate3d(${(currentX * 14).toFixed(2)}px, ${(currentY * 14).toFixed(2)}px, 0)`;
      }
      if (Math.abs(dx) > 0.005 || Math.abs(dy) > 0.005) {
        rafId = requestAnimationFrame(tick);
      }
    };

    const onMove = (e: PointerEvent) => {
      if (document.hidden) return;
      targetX = (e.clientX / window.innerWidth - 0.5) * 2;
      targetY = (e.clientY / window.innerHeight - 0.5) * 2;
      if (!rafId) rafId = requestAnimationFrame(tick);
    };

    const onVisibility = () => {
      if (document.hidden && rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pointermove', onMove);
      document.removeEventListener('visibilitychange', onVisibility);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, []);

  const identifierError = getIdentifierError();
  const passwordError = getPasswordError();
  const forgotError = getForgotIdentifierError();

  return (
    <div
      className="relative min-h-screen w-full flex flex-col justify-center overflow-hidden bg-gradient-to-br from-[#eef7fe] via-[#e2f2fd] to-[#f4faff] text-[#172334] selection:bg-[#087bae]/20"
      style={{ fontFamily: "'Poppins', 'Plus Jakarta Sans', system-ui, sans-serif" }}
    >
      <style>{`
        @keyframes loginFloatSlow {
          0%, 100% { transform: translate3d(0, 0, 0) rotate(0deg); }
          50% { transform: translate3d(8px, -14px, 0) rotate(4deg); }
        }
        @keyframes loginFloatMed {
          0%, 100% { transform: translate3d(0, 0, 0) rotate(0deg); }
          50% { transform: translate3d(-10px, 12px, 0) rotate(-4deg); }
        }
        @keyframes loginFloatFast {
          0%, 100% { transform: translate3d(0, 0, 0) rotate(0deg); }
          50% { transform: translate3d(6px, -10px, 0) rotate(3deg); }
        }
        @keyframes loginCardEnter {
          from { opacity: 0; transform: translate3d(0, 14px, 0) scale(0.985); }
          to { opacity: 1; transform: translate3d(0, 0, 0) scale(1); }
        }
        @keyframes loginSparkleTwinkle {
          0%, 100% { opacity: 0.35; transform: scale(0.8) rotate(0deg); }
          50% { opacity: 1; transform: scale(1.18) rotate(18deg); }
        }
        .login-float-slow { animation: loginFloatSlow 9s ease-in-out infinite; will-change: transform; }
        .login-float-med { animation: loginFloatMed 7s ease-in-out infinite; will-change: transform; }
        .login-float-fast { animation: loginFloatFast 5.5s ease-in-out infinite; will-change: transform; }
        .login-sparkle { animation: loginSparkleTwinkle 3.8s ease-in-out infinite; will-change: transform, opacity; }
        .login-sparkle-delay { animation: loginSparkleTwinkle 4.6s ease-in-out 1.4s infinite; will-change: transform, opacity; }
        .login-card-enter { animation: loginCardEnter 0.42s cubic-bezier(0.22, 1, 0.36, 1) both; }
        @media (prefers-reduced-motion: reduce) {
          .login-float-slow, .login-float-med, .login-float-fast,
          .login-sparkle, .login-sparkle-delay, .login-card-enter {
            animation: none !important;
          }
        }
      `}</style>

      {/* Seamless Soft Sky-Blue Gradient Background with Subtle Ambient Bokeh Glow (Zero Harsh Lines) */}
      <div
        ref={bgParallaxRef}
        className="pointer-events-none fixed -inset-8 z-0 overflow-hidden"
        style={{ willChange: 'transform' }}
        aria-hidden="true"
      >
        {/* Seamless Soft Modern School Campus Illustration (centered) */}
        <img
          src={loginCampusBg}
          alt=""
          className="absolute inset-0 h-full w-full object-cover opacity-[0.46] mix-blend-multiply"
          style={{
            objectPosition: '50% 62%',
            transform: 'translateY(-6%) scale(1.06)',
            maskImage: 'radial-gradient(ellipse 90% 85% at 50% 52%, rgba(0,0,0,1) 42%, rgba(0,0,0,0.45) 75%, rgba(0,0,0,0) 100%)',
            WebkitMaskImage: 'radial-gradient(ellipse 90% 85% at 50% 52%, rgba(0,0,0,1) 42%, rgba(0,0,0,0.45) 75%, rgba(0,0,0,0) 100%)',
          }}
        />

        {/* Seamless ambient sky-blue & soft white radial glows */}
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 65% 60% at 22% 45%, rgba(125,211,252,0.28) 0%, rgba(186,230,253,0.12) 45%, transparent 75%), radial-gradient(ellipse 55% 65% at 78% 52%, rgba(56,189,248,0.18) 0%, rgba(224,242,254,0.14) 50%, transparent 78%), radial-gradient(circle at 50% 10%, rgba(255,255,255,0.65) 0%, transparent 55%)',
          }}
        />

        {/* Subtle ambient bokeh glow orbs */}
        <div className="login-float-slow absolute left-[6%] top-[14%] h-40 w-40 rounded-full bg-white/40 blur-2xl" />
        <div className="login-float-med absolute left-[28%] bottom-[10%] h-52 w-52 rounded-full bg-[#bae6fd]/35 blur-3xl" />
        <div className="login-float-slow absolute right-[12%] top-[12%] h-48 w-48 rounded-full bg-[#e0f2fe]/55 blur-3xl" />
        <div className="login-float-med absolute right-[6%] bottom-[14%] h-44 w-44 rounded-full bg-[#7dd3fc]/25 blur-3xl" />

        {/* Soft themed flowing light ribbons */}
        <svg
          className="absolute inset-0 h-full w-full opacity-55"
          viewBox="0 0 1440 900"
          preserveAspectRatio="none"
          fill="none"
        >
          <path
            d="M -120 260 C 260 120, 620 420, 1020 220 C 1260 100, 1420 240, 1560 170"
            stroke="url(#softThemeWaveA)"
            strokeWidth="2"
          />
          <path
            d="M -100 690 C 320 790, 660 510, 1080 680 C 1300 765, 1430 620, 1560 660"
            stroke="url(#softThemeWaveB)"
            strokeWidth="1.8"
          />
          <defs>
            <linearGradient id="softThemeWaveA" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0" />
              <stop offset="50%" stopColor="#ffffff" stopOpacity="0.8" />
              <stop offset="100%" stopColor="#7dd3fc" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="softThemeWaveB" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#7dd3fc" stopOpacity="0" />
              <stop offset="50%" stopColor="#ffffff" stopOpacity="0.7" />
              <stop offset="100%" stopColor="#38bdf8" stopOpacity="0" />
            </linearGradient>
          </defs>
        </svg>

        {/* Floating translucent bubbles */}
        <div className="login-float-slow absolute left-[8%] top-[20%] h-14 w-14 rounded-full border border-white/65 bg-white/30 shadow-[inset_0_4px_12px_rgba(255,255,255,0.85),0_8px_24px_rgba(56,189,248,0.12)] backdrop-blur-sm" />
        <div className="login-float-med absolute left-[14%] top-[62%] h-9 w-9 rounded-full border border-white/60 bg-white/25 shadow-[inset_0_3px_10px_rgba(255,255,255,0.8)] backdrop-blur-sm" />
        <div className="login-float-fast absolute left-[42%] top-[14%] h-7 w-7 rounded-full border border-white/70 bg-white/35 shadow-[inset_0_2px_8px_rgba(255,255,255,0.9)]" />
        <div className="login-float-med absolute right-[11%] bottom-[20%] h-16 w-16 rounded-full border border-white/65 bg-white/28 shadow-[inset_0_4px_14px_rgba(255,255,255,0.85),0_8px_28px_rgba(56,189,248,0.14)] backdrop-blur-sm" />
        <div className="login-float-slow absolute right-[24%] top-[11%] h-10 w-10 rounded-full border border-white/60 bg-white/25 shadow-[inset_0_3px_10px_rgba(255,255,255,0.85)]" />
        <div className="login-float-fast absolute right-[6%] top-[44%] h-6 w-6 rounded-full border border-white/70 bg-white/35 shadow-[inset_0_2px_6px_rgba(255,255,255,0.9)]" />

        {/* Glowing accent dots */}
        <div className="login-float-fast absolute left-[19%] bottom-[17%] h-3 w-3 rounded-full bg-[#38bdf8]/55 shadow-[0_0_16px_rgba(56,189,248,0.65)]" />
        <div className="login-float-med absolute right-[19%] top-[17%] h-2.5 w-2.5 rounded-full bg-[#0ea5e9]/45 shadow-[0_0_14px_rgba(14,165,233,0.55)]" />

        {/* Faint geometric hexagons */}
        <svg className="login-float-slow absolute right-[36%] top-[16%] h-16 w-16 opacity-25" viewBox="0 0 100 100" fill="none">
          <polygon points="50,5 90,27.5 90,72.5 50,95 10,72.5 10,27.5" stroke="#087bae" strokeWidth="2.5" />
        </svg>
        <svg className="login-float-med absolute right-[7%] bottom-[16%] h-20 w-20 opacity-20" viewBox="0 0 100 100" fill="none">
          <polygon points="50,5 90,27.5 90,72.5 50,95 10,72.5 10,27.5" stroke="#38bdf8" strokeWidth="2.5" />
        </svg>

        {/* Twinkling 4-point sparkles */}
        {[
          { cls: 'left-[16%] top-[28%] h-5 w-5 login-sparkle', color: '#ffffff' },
          { cls: 'left-[37%] top-[22%] h-4 w-4 login-sparkle-delay', color: '#38bdf8' },
          { cls: 'left-[11%] bottom-[28%] h-4 w-4 login-sparkle-delay', color: '#ffffff' },
          { cls: 'left-[45%] bottom-[18%] h-5 w-5 login-sparkle', color: '#7dd3fc' },
          { cls: 'right-[16%] top-[24%] h-5 w-5 login-sparkle', color: '#ffffff' },
          { cls: 'right-[8%] bottom-[32%] h-4 w-4 login-sparkle-delay', color: '#38bdf8' },
        ].map((sp, i) => (
          <svg
            key={i}
            viewBox="0 0 24 24"
            fill="none"
            className={`absolute ${sp.cls}`}
            style={{ filter: 'drop-shadow(0 0 8px rgba(255,255,255,0.9))' }}
          >
            <path
              d="M12 2L14.2 9.8L22 12L14.2 14.2L12 22L9.8 14.2L2 12L9.8 9.8L12 2Z"
              fill={sp.color}
            />
          </svg>
        ))}
      </div>

      {/* Minimal Back Control (only when navigated from landing) */}
      {onBack && (
        <div className="fixed left-4 top-4 z-30 sm:left-6 sm:top-6">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#d9e7f0] bg-white/90 px-3.5 py-2 text-xs font-semibold text-[#087bae] shadow-sm backdrop-blur-md transition-[transform,background-color,border-color,box-shadow] duration-200 ease-out hover:-translate-y-0.5 hover:border-[#b7dcf0] hover:bg-[#e5f5fc] hover:shadow-md active:scale-[0.97] cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back</span>
          </button>
        </div>
      )}

      {/* 2-Column Layout: Left 3D Educational Scene + Right Frosted Glassmorphism Login Card */}
      <main className="relative z-20 mx-auto grid w-full max-w-7xl grid-cols-1 items-center gap-6 px-4 pt-20 pb-8 lg:grid-cols-12 lg:gap-10 lg:py-8">
        {/* LEFT: Coordinated 3D Educational Illustration + SaaS Hero Headline & Subtext */}
        <div className="order-2 lg:order-1 lg:col-span-6 flex flex-col items-center justify-center text-center lg:pt-8 lg:-translate-x-14 xl:-translate-x-20">
          <Suspense fallback={<div className="h-[250px] sm:h-[280px] lg:h-[300px] w-full" />}>
            <LoginEduScene />
          </Suspense>
          <div className="max-w-md px-4 space-y-2">
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[#0f2942]">
              Empowering Smart Campus Management
            </h2>
            <p className="text-xs sm:text-sm leading-relaxed text-[#4b6584]">
              Streamline academics, attendance, and student success in one unified portal.
            </p>
          </div>
        </div>

        {/* RIGHT: Borderless, Cardless Native Login Form directly on the Unified Backdrop */}
        <div className="order-1 lg:order-2 lg:col-span-6 mx-auto w-full max-w-[27rem]">
          <div className="login-card-enter w-full">

          <div className="p-6 sm:p-8">
            {/* Dynamic Organization Logo & Heading */}
            <div className="mb-6 flex flex-col items-center text-center space-y-2.5">
              <div className="flex h-14 w-14 items-center justify-center overflow-hidden rounded-2xl border border-[#dceaf2] bg-white p-1.5 shadow-sm">
                {effectiveLogo ? (
                  <img
                    src={resolveMediaUrl(effectiveLogo)}
                    alt={effectiveName || 'Organization Logo'}
                    className="h-full w-full object-contain"
                    onError={() => {
                      if (isSuperAdminLogin) {
                        setSuperAdminBranding((prev) => ({ ...prev, logoUrl: '' }));
                      } else {
                        setSchoolProfile((prev) => ({ ...prev, logoUrl: '' }));
                      }
                    }}
                  />
                ) : isSuperAdminLogin ? (
                  <ShieldCheck className="h-7 w-7 text-[#087bae]" />
                ) : (
                  <GraduationCap className="h-7 w-7 text-[#087bae]" />
                )}
              </div>
              <div>
                {effectiveName ? (
                  <h1 className="text-lg sm:text-xl font-bold tracking-tight text-[#172334]">
                    {effectiveName}
                  </h1>
                ) : (
                  <div className="mx-auto h-6 w-48 animate-pulse rounded-lg bg-[#d9e7f0]/70" />
                )}
                {mode !== 'login' && (
                  <p className="mt-1 text-xs font-medium text-[#64748b]">
                    {mode === 'setup-superadmin' && 'Initial System Setup'}
                    {mode === 'forgot' && 'Reset Your Password'}
                    {mode === 'verify-otp' && 'Enter Verification Code'}
                    {mode === 'reset-password' && 'Create New Password'}
                  </p>
                )}
              </div>
            </div>

            {error && (
              <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
                <span className="leading-relaxed">{error}</span>
              </div>
            )}

            {/* MODE 1: SIGN IN */}
            {mode === 'login' && (
              <form key="mode-login" onSubmit={handleLoginSubmit} noValidate className="login-card-enter space-y-3.5">
                {initialRole && (
                  <div className="flex items-center justify-center gap-1.5 rounded-full border border-[#d9e7f0] bg-[#e5f5fc] px-3 py-1 text-xs font-semibold text-[#087bae]">
                    {initialRole === 'Super Admin' ? (
                      <ShieldCheck className="h-3.5 w-3.5" />
                    ) : initialRole === 'Parent' ? (
                      <Users className="h-3.5 w-3.5" />
                    ) : (
                      <GraduationCap className="h-3.5 w-3.5" />
                    )}
                    <span>{initialRole} Portal</span>
                  </div>
                )}

                <div className="space-y-1 text-left">
                  <label className="block text-xs font-semibold text-[#172334]">
                    {initialRole === 'Super Admin'
                      ? 'Email or Username'
                      : 'Email, Mobile Number or Student ID'}{' '}
                    <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative group">
                    <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-[#64748b] transition-colors duration-200 group-focus-within:text-[#087bae]">
                      <Mail className="h-4 w-4" />
                    </div>
                    <input
                      type="text"
                      name="username"
                      autoComplete="username"
                      value={identifier}
                      onChange={(e) => handleIdentifierChange(e.target.value)}
                      onBlur={() => setIdentifierTouched(true)}
                      placeholder={
                        initialRole === 'Super Admin'
                          ? 'Enter email or username'
                          : 'Enter email, mobile number or Student ID'
                      }
                      className={`w-full rounded-xl border bg-[#fafcfe] py-2.5 pl-10 pr-3.5 text-sm font-medium text-[#172334] placeholder-[#94a3b8] transition-[border-color,background-color,box-shadow] duration-200 ease-out focus:outline-none focus:ring-4 ${
                        identifierError
                          ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/15'
                          : 'border-[#d9e7f0] hover:border-[#b5d4e6] hover:bg-white focus:border-[#087bae] focus:bg-white focus:ring-[#087bae]/15'
                      }`}
                    />
                  </div>
                  <div
                    className={`flex min-h-[16px] items-center gap-1 text-[11px] font-medium text-rose-600 transition-opacity duration-150 ${
                      identifierError ? 'opacity-100' : 'pointer-events-none opacity-0'
                    }`}
                    aria-live="polite"
                  >
                    <AlertCircle className="h-3 w-3 shrink-0" />
                    <span>{identifierError || ''}</span>
                  </div>
                </div>

                <div className="space-y-1 text-left">
                  <label className="block text-xs font-semibold text-[#172334]">
                    Password <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative group">
                    <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-[#64748b] transition-colors duration-200 group-focus-within:text-[#087bae]">
                      <Lock className="h-4 w-4" />
                    </div>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      name="password"
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => handlePasswordChange(e.target.value)}
                      onBlur={() => setPasswordTouched(true)}
                      placeholder="Enter your password"
                      className={`w-full rounded-xl border bg-[#fafcfe] py-2.5 pl-10 pr-10 text-sm font-medium text-[#172334] placeholder-[#94a3b8] transition-[border-color,background-color,box-shadow] duration-200 ease-out focus:outline-none focus:ring-4 ${
                        passwordError
                          ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/15'
                          : 'border-[#d9e7f0] hover:border-[#b5d4e6] hover:bg-white focus:border-[#087bae] focus:bg-white focus:ring-[#087bae]/15'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      title={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute inset-y-0 right-0 flex items-center pr-3.5 text-[#64748b] transition-[transform,color] duration-150 hover:text-[#087bae] active:scale-90 cursor-pointer"
                      tabIndex={-1}
                    >
                      {showPassword ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                    </button>
                  </div>
                  <div
                    className={`flex min-h-[16px] items-center gap-1 text-[11px] font-medium text-rose-600 transition-opacity duration-150 ${
                      passwordError ? 'opacity-100' : 'pointer-events-none opacity-0'
                    }`}
                    aria-live="polite"
                  >
                    <AlertCircle className="h-3 w-3 shrink-0" />
                    <span>{passwordError || ''}</span>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-0.5">
                  <label className="group flex cursor-pointer select-none items-center gap-2">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={handleRememberMeChange}
                      className="h-4 w-4 rounded border-[#d9e7f0] text-[#087bae] accent-[#087bae] transition-transform duration-150 focus:ring-[#087bae] active:scale-90 cursor-pointer"
                    />
                    <span className="text-xs font-medium text-[#64748b] transition-colors duration-150 group-hover:text-[#172334]">
                      Remember Me
                    </span>
                  </label>

                  <button
                    type="button"
                    onClick={() => {
                      setError('');
                      setMode('forgot');
                    }}
                    className="rounded-md px-1 py-0.5 text-xs font-semibold text-[#087bae] transition-[color,transform] duration-150 hover:text-[#075b86] hover:underline active:scale-[0.97] cursor-pointer"
                  >
                    Forgot Password?
                  </button>
                </div>

                <div className="pt-1">
                  <button
                    type="submit"
                    disabled={loading}
                    className="group flex h-[44px] w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold text-white shadow-[0_8px_20px_-4px_rgba(8,123,174,0.35)] transition-[transform,box-shadow,filter,opacity] duration-200 ease-out hover:-translate-y-0.5 hover:shadow-[0_12px_26px_-4px_rgba(8,123,174,0.44)] hover:brightness-105 active:translate-y-0 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-80 cursor-pointer"
                    style={{ background: 'linear-gradient(135deg, #087bae 0%, #18bcef 100%)' }}
                  >
                    {loading ? (
                      <>
                        <div className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                        <span>Signing In...</span>
                      </>
                    ) : (
                      <>
                        <span>Sign In</span>
                        <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />
                      </>
                    )}
                  </button>
                </div>

                {isSetupRequired && typeof window !== 'undefined' && window.location.hash.includes('setup') && (
                  <div className="border-t border-[#dceaf2] pt-3 text-center">
                    <button
                      type="button"
                      onClick={() => {
                        setError('');
                        setMode('setup-superadmin');
                      }}
                      className="mx-auto flex items-center justify-center gap-1 text-xs font-semibold text-amber-600 hover:text-amber-700"
                    >
                      <ShieldCheck className="h-3.5 w-3.5" /> Initial Setup: Create Super Admin
                    </button>
                  </div>
                )}
              </form>
            )}

            {/* MODE 2: INITIAL SUPER ADMIN SETUP */}
            {mode === 'setup-superadmin' && (
              <form onSubmit={handleSetupSuperAdminSubmit} noValidate className="space-y-3">
                <div className="space-y-1 text-left">
                  <label className="block text-xs font-semibold text-[#172334]">
                    Full Name <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <UserIcon className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#64748b]" />
                    <input
                      type="text"
                      required
                      value={saSetupForm.fullName}
                      onChange={(e) => {
                        setSaSetupForm({ ...saSetupForm, fullName: e.target.value });
                        if (error) setError('');
                      }}
                      placeholder="System Administrator"
                      className="w-full rounded-xl border border-[#d9e7f0] bg-[#fafcfe] py-2.5 pl-10 pr-3.5 text-sm font-medium text-[#172334] focus:border-[#087bae] focus:bg-white focus:outline-none focus:ring-4 focus:ring-[#087bae]/15"
                    />
                  </div>
                </div>

                <div className="space-y-1 text-left">
                  <label className="block text-xs font-semibold text-[#172334]">
                    Email Address <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#64748b]" />
                    <input
                      type="email"
                      required
                      value={saSetupForm.email}
                      onChange={(e) => {
                        setSaSetupForm({ ...saSetupForm, email: e.target.value });
                        if (error) setError('');
                      }}
                      placeholder="admin@yourschool.com"
                      className="w-full rounded-xl border border-[#d9e7f0] bg-[#fafcfe] py-2.5 pl-10 pr-3.5 text-sm font-medium text-[#172334] focus:border-[#087bae] focus:bg-white focus:outline-none focus:ring-4 focus:ring-[#087bae]/15"
                    />
                  </div>
                </div>

                <div className="space-y-1 text-left">
                  <label className="block text-xs font-semibold text-[#172334]">
                    Mobile Number <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <Phone className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#64748b]" />
                    <input
                      type="tel"
                      required
                      value={saSetupForm.mobileNumber}
                      onChange={(e) => {
                        setSaSetupForm({ ...saSetupForm, mobileNumber: e.target.value });
                        if (error) setError('');
                      }}
                      placeholder="9876543210"
                      className="w-full rounded-xl border border-[#d9e7f0] bg-[#fafcfe] py-2.5 pl-10 pr-3.5 text-sm font-medium text-[#172334] focus:border-[#087bae] focus:bg-white focus:outline-none focus:ring-4 focus:ring-[#087bae]/15"
                    />
                  </div>
                </div>

                <div className="space-y-1 text-left">
                  <label className="block text-xs font-semibold text-[#172334]">
                    Password <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#64748b]" />
                    <input
                      type={showSaPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      minLength={6}
                      value={saSetupForm.password}
                      onChange={(e) => {
                        setSaSetupForm({ ...saSetupForm, password: e.target.value });
                        if (error) setError('');
                      }}
                      placeholder="Min 6 characters"
                      className="w-full rounded-xl border border-[#d9e7f0] bg-[#fafcfe] py-2.5 pl-10 pr-10 text-sm font-medium text-[#172334] focus:border-[#087bae] focus:bg-white focus:outline-none focus:ring-4 focus:ring-[#087bae]/15"
                    />
                    <button
                      type="button"
                      onClick={() => setShowSaPassword(!showSaPassword)}
                      className="absolute inset-y-0 right-0 flex items-center pr-3.5 text-[#64748b] cursor-pointer"
                      tabIndex={-1}
                    >
                      {showSaPassword ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <div className="space-y-1 text-left">
                  <label className="block text-xs font-semibold text-[#172334]">
                    Confirm Password <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#64748b]" />
                    <input
                      type={showSaConfirmPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      value={saSetupForm.confirmPassword}
                      onChange={(e) => {
                        setSaSetupForm({ ...saSetupForm, confirmPassword: e.target.value });
                        if (error) setError('');
                      }}
                      placeholder="Re-enter password"
                      className="w-full rounded-xl border border-[#d9e7f0] bg-[#fafcfe] py-2.5 pl-10 pr-10 text-sm font-medium text-[#172334] focus:border-[#087bae] focus:bg-white focus:outline-none focus:ring-4 focus:ring-[#087bae]/15"
                    />
                    <button
                      type="button"
                      onClick={() => setShowSaConfirmPassword(!showSaConfirmPassword)}
                      className="absolute inset-y-0 right-0 flex items-center pr-3.5 text-[#64748b] cursor-pointer"
                      tabIndex={-1}
                    >
                      {showSaConfirmPassword ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-semibold text-white shadow-[0_8px_20px_-4px_rgba(8,123,174,0.35)] transition-all hover:brightness-105 disabled:opacity-70 cursor-pointer"
                  style={{ background: 'linear-gradient(135deg, #087bae 0%, #18bcef 100%)' }}
                >
                  {loading ? (
                    <div className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                  ) : (
                    <>
                      <span>Create Super Admin</span>
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setMode('login');
                  }}
                  className="w-full text-center text-xs font-semibold text-[#64748b] hover:text-[#087bae] cursor-pointer"
                >
                  Already have an account? Sign In
                </button>
              </form>
            )}

            {/* MODE 3: FORGOT PASSWORD */}
            {mode === 'forgot' && (
              <form key="mode-forgot" onSubmit={handleForgotSubmit} noValidate className="login-card-enter space-y-4">
                <div className="space-y-1.5 text-left">
                  <label className="block text-xs font-semibold text-[#172334]">
                    Email or Mobile Number <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative group">
                    <Mail className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#64748b] transition-colors duration-200 group-focus-within:text-[#087bae]" />
                    <input
                      type="text"
                      name="email"
                      autoComplete="email"
                      value={forgotIdentifier}
                      onChange={(e) => {
                        setForgotIdentifier(e.target.value);
                        if (error) setError('');
                      }}
                      onBlur={() => setForgotIdentifierTouched(true)}
                      placeholder="Enter registered email or phone"
                      className={`w-full rounded-xl border bg-[#fafcfe] py-2.5 pl-10 pr-3.5 text-sm font-medium text-[#172334] placeholder-[#94a3b8] transition-[border-color,background-color,box-shadow] duration-200 ease-out focus:outline-none focus:ring-4 ${
                        forgotError || (error && mode === 'forgot')
                          ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/15'
                          : 'border-[#d9e7f0] hover:border-[#b5d4e6] hover:bg-white focus:border-[#087bae] focus:bg-white focus:ring-[#087bae]/15'
                      }`}
                    />
                  </div>
                  {forgotError && (
                    <div className="flex items-center gap-1 text-xs font-medium text-rose-600">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                      <span>{forgotError}</span>
                    </div>
                  )}
                </div>

                <div className="space-y-2.5 pt-1">
                  <button
                    type="submit"
                    disabled={loading}
                    className="flex h-[44px] w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold text-white shadow-[0_8px_20px_-4px_rgba(8,123,174,0.35)] transition-[transform,box-shadow,filter,opacity] duration-200 ease-out hover:-translate-y-0.5 hover:shadow-[0_12px_26px_-4px_rgba(8,123,174,0.44)] hover:brightness-105 active:translate-y-0 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-80 cursor-pointer"
                    style={{ background: 'linear-gradient(135deg, #087bae 0%, #18bcef 100%)' }}
                  >
                    {loading ? (
                      <div className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                    ) : (
                      <>
                        <span>Send Verification OTP</span>
                        <ArrowRight className="h-4 w-4" />
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setError('');
                      setMode('login');
                    }}
                    className="w-full rounded-xl border border-[#d9e7f0] bg-[#e5f5fc] py-2.5 text-xs font-semibold text-[#087bae] transition-[transform,background-color,border-color] duration-200 hover:border-[#b7dcf0] hover:bg-[#d7effa] active:scale-[0.98] cursor-pointer"
                  >
                    Back to Sign In
                  </button>
                </div>
              </form>
            )}

            {/* MODE 4: VERIFY OTP */}
            {mode === 'verify-otp' && (
              <form key="mode-otp" onSubmit={handleVerifyOtpSubmit} noValidate className="login-card-enter space-y-4">
                <div className="space-y-1.5 text-left">
                  <label className="block text-xs font-semibold text-[#172334]">
                    6-Digit Verification Code <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    name="one-time-code"
                    autoComplete="one-time-code"
                    value={otp}
                    onChange={(e) => {
                      setOtp(e.target.value.replace(/\D/g, ''));
                      if (error) setError('');
                    }}
                    onBlur={() => setOtpTouched(true)}
                    placeholder="123456"
                    maxLength={6}
                    className={`w-full rounded-xl border bg-[#fafcfe] px-4 py-3 text-center text-2xl font-bold tracking-[0.4em] text-[#172334] placeholder-[#cbd5e1] transition-[border-color,background-color,box-shadow] duration-200 ease-out focus:outline-none focus:ring-4 ${
                      (!otp.trim() && (otpTouched || otpSubmitted)) || (error && mode === 'verify-otp')
                        ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/15'
                        : 'border-[#d9e7f0] hover:border-[#b5d4e6] hover:bg-white focus:border-[#087bae] focus:bg-white focus:ring-[#087bae]/15'
                    }`}
                  />
                  {!otp.trim() && (otpTouched || otpSubmitted) && (
                    <div className="flex items-center justify-center gap-1 text-xs font-medium text-rose-600">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                      <span>Verification code is required</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between px-1 pt-1 text-xs">
                    <span className="text-[#64748b]">Didn&apos;t receive code?</span>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={async () => {
                        setError('');
                        setLoading(true);
                        try {
                          await sendOtp(forgotIdentifier.trim());
                          addToast('info', 'OTP Resent', `New code sent to ${forgotIdentifier.trim()}`);
                        } catch (err: any) {
                          setError(err?.message || 'Failed to resend code');
                        } finally {
                          setLoading(false);
                        }
                      }}
                      className="font-semibold text-[#087bae] transition-[color,transform] duration-150 hover:text-[#075b86] hover:underline active:scale-[0.97] disabled:opacity-50 cursor-pointer"
                    >
                      Resend Code
                    </button>
                  </div>
                </div>

                <div className="space-y-2.5 pt-1">
                  <button
                    type="submit"
                    disabled={loading || otp.length < 6}
                    className="flex h-[44px] w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold text-white shadow-[0_8px_20px_-4px_rgba(8,123,174,0.35)] transition-[transform,box-shadow,filter,opacity] duration-200 ease-out hover:-translate-y-0.5 hover:shadow-[0_12px_26px_-4px_rgba(8,123,174,0.44)] hover:brightness-105 active:translate-y-0 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-70 cursor-pointer"
                    style={{ background: 'linear-gradient(135deg, #087bae 0%, #18bcef 100%)' }}
                  >
                    {loading ? (
                      <div className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                    ) : (
                      <>
                        <span>Verify Code</span>
                        <CheckCircle2 className="h-4 w-4" />
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setError('');
                      setMode('forgot');
                    }}
                    className="w-full rounded-xl border border-[#d9e7f0] bg-[#e5f5fc] py-2.5 text-xs font-semibold text-[#087bae] transition-[transform,background-color,border-color] duration-200 hover:border-[#b7dcf0] hover:bg-[#d7effa] active:scale-[0.98] cursor-pointer"
                  >
                    Back to Email / Phone
                  </button>
                </div>
              </form>
            )}

            {/* MODE 5: RESET PASSWORD */}
            {mode === 'reset-password' && (
              <form key="mode-reset" onSubmit={handleResetPasswordSubmit} noValidate className="login-card-enter space-y-4">
                <div className="space-y-1.5 text-left">
                  <label className="block text-xs font-semibold text-[#172334]">
                    New Password <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="password"
                    name="new-password"
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => {
                      setNewPassword(e.target.value);
                      if (error) setError('');
                    }}
                    onBlur={() => setNewPasswordTouched(true)}
                    placeholder="Min. 6 characters"
                    className={`w-full rounded-xl border bg-[#fafcfe] px-3.5 py-2.5 text-sm font-medium text-[#172334] placeholder-[#94a3b8] transition-[border-color,background-color,box-shadow] duration-200 ease-out focus:outline-none focus:ring-4 ${
                      !newPassword && (newPasswordTouched || resetSubmitted)
                        ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/15'
                        : 'border-[#d9e7f0] hover:border-[#b5d4e6] hover:bg-white focus:border-[#087bae] focus:bg-white focus:ring-[#087bae]/15'
                    }`}
                  />
                  {!newPassword && (newPasswordTouched || resetSubmitted) && (
                    <div className="flex items-center gap-1 text-xs font-medium text-rose-600">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                      <span>New password is required</span>
                    </div>
                  )}
                </div>

                <div className="space-y-1.5 text-left">
                  <label className="block text-xs font-semibold text-[#172334]">
                    Confirm New Password <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="password"
                    name="confirm-new-password"
                    autoComplete="new-password"
                    value={confirmNewPassword}
                    onChange={(e) => {
                      setConfirmNewPassword(e.target.value);
                      if (error) setError('');
                    }}
                    onBlur={() => setConfirmNewPasswordTouched(true)}
                    placeholder="Re-type new password"
                    className={`w-full rounded-xl border bg-[#fafcfe] px-3.5 py-2.5 text-sm font-medium text-[#172334] placeholder-[#94a3b8] transition-[border-color,background-color,box-shadow] duration-200 ease-out focus:outline-none focus:ring-4 ${
                      !confirmNewPassword && (confirmNewPasswordTouched || resetSubmitted)
                        ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/15'
                        : 'border-[#d9e7f0] hover:border-[#b5d4e6] hover:bg-white focus:border-[#087bae] focus:bg-white focus:ring-[#087bae]/15'
                    }`}
                  />
                  {!confirmNewPassword && (confirmNewPasswordTouched || resetSubmitted) && (
                    <div className="flex items-center gap-1 text-xs font-medium text-rose-600">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                      <span>Please confirm your password</span>
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={loading || !newPassword || !confirmNewPassword}
                  className="flex h-[44px] w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold text-white shadow-[0_8px_20px_-4px_rgba(8,123,174,0.35)] transition-[transform,box-shadow,filter,opacity] duration-200 ease-out hover:-translate-y-0.5 hover:shadow-[0_12px_26px_-4px_rgba(8,123,174,0.44)] hover:brightness-105 active:translate-y-0 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-70 cursor-pointer"
                  style={{ background: 'linear-gradient(135deg, #087bae 0%, #18bcef 100%)' }}
                >
                  {loading ? (
                    <div className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                  ) : (
                    <>
                      <span>Save & Sign In</span>
                      <CheckCircle2 className="h-4 w-4" />
                    </>
                  )}
                </button>
              </form>
            )}
          </div>
        </div>
        </div>
      </main>
    </div>
  );
};
