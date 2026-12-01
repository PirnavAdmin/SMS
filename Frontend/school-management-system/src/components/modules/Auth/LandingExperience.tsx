import React, { useState, useEffect, useRef, Suspense, lazy } from 'react';
import { gsap } from 'gsap';
import { ArrowRight, CalendarCheck, ShieldCheck } from 'lucide-react';
import { DEFAULT_THEME, applyThemeToDocument } from '../../../context/ThemeContext';
import { fetchCompanyProfileApi } from '../../../api/superadmin';
import { resolveMediaUrl } from '../../../utils/mediaUtils';
import { useSmoothScroll } from './landing/hooks/useSmoothScroll';
import { useReducedMotion } from './landing/hooks/useReducedMotion';
import { useScrollProgressRef } from './landing/hooks/useScrollProgress';
import { FloatingNav } from './landing/components/FloatingNav';
import { MagneticButton } from './landing/components/MagneticButton';
import { RequestModal } from './landing/components/RequestModal';
import { AmbientField } from './landing/components/AmbientField';
import { KineticManifesto } from './landing/scenes/KineticManifesto';
import { ModuleExplorer } from './landing/scenes/ModuleExplorer';
import { LiveDemos } from './landing/scenes/LiveDemos';
import { SubscriptionsShowcase } from './landing/scenes/SubscriptionsShowcase';
import { Convergence } from './landing/scenes/Convergence';
import './landing/landingAnimations.css';

const ParticleSphere = lazy(() =>
  import('./landing/three/ParticleSphere').then((m) => ({ default: m.ParticleSphere })),
);
const EcosystemNetwork = lazy(() =>
  import('./landing/three/EcosystemNetwork').then((m) => ({ default: m.EcosystemNetwork })),
);

interface PlatformProfile {
  companyName: string;
  tagline: string;
  logoUrl: string;
  address: string;
  supportEmail: string;
  supportPhone: string;
  websiteUrl: string;
}

interface LandingExperienceProps {
  onLoginClick: (role?: string) => void;
  onPreloadLogin?: () => void;
  isNavigatingToLogin?: boolean;
}

// PeopleHRSync Ocean-Blue -> Cyan gradient palette
const GRADIENT_PALETTE = [
  '#087bae', '#0981b4', '#0a88ba', '#0b8ec0', '#0c95c6', '#0d9bcc',
  '#0ea2d2', '#10a8d8', '#11afde', '#13b5e4', '#14bbe9', '#16beec',
  '#17bfee', '#18bcef', '#18bcef', '#18bcef', '#18bcef',
];

export const LandingExperience: React.FC<LandingExperienceProps> = ({
  onLoginClick,
  onPreloadLogin,
  isNavigatingToLogin = false,
}) => {
  const reducedMotion = useReducedMotion();
  const scrollProgressRef = useScrollProgressRef();
  const [hoveredEcoModule, setHoveredEcoModule] = useState<string | null>(null);
  const [showRequestModal, setShowRequestModal] = useState(false);
  const heroHeadlineRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    applyThemeToDocument(DEFAULT_THEME.primary, DEFAULT_THEME.secondary);
    document.documentElement.classList.remove('dark');
  }, []);

  useSmoothScroll();

  const [profile, setProfile] = useState<PlatformProfile>({
    companyName: '',
    tagline: '',
    logoUrl: '',
    address: '',
    supportEmail: '',
    supportPhone: '',
    websiteUrl: '',
  });

  useEffect(() => {
    let mounted = true;
    const loadProfile = () => {
      fetchCompanyProfileApi()
        .then((data) => {
          if (mounted && data) {
            setProfile({
              companyName: data.companyName || '',
              tagline: data.tagline || '',
              logoUrl: data.logoUrl || '',
              address: data.address || '',
              supportEmail: data.supportEmail || '',
              supportPhone: data.supportPhone || '',
              websiteUrl: data.websiteUrl || '',
            });
          }
        })
        .catch(() => {});
    };

    loadProfile();
    window.addEventListener('superadmin_profile_updated', loadProfile);
    window.addEventListener('company_profile_updated', loadProfile);
    return () => {
      mounted = false;
      window.removeEventListener('superadmin_profile_updated', loadProfile);
      window.removeEventListener('company_profile_updated', loadProfile);
    };
  }, []);

  useEffect(() => {
    if (reducedMotion || !heroHeadlineRef.current) return;
    const chars = heroHeadlineRef.current.querySelectorAll('.hero-char');
    if (!chars.length) return;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        chars,
        { y: 18, opacity: 0 },
        {
          y: 0,
          opacity: 1,
          duration: 0.4,
          stagger: 0.011,
          ease: 'power3.out',
        },
      );
    }, heroHeadlineRef);

    return () => ctx.revert();
  }, [reducedMotion]);

  const resolvedLogo = profile.logoUrl ? resolveMediaUrl(profile.logoUrl) : '';

  const scrollTo = (id: string) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const renderAnimatedText = (text: string, useGradient = false) => {
    let charIndex = 0;
    return text.split(' ').map((word, wIdx, words) => (
      <span key={`${text}-w-${wIdx}`} className="inline-block whitespace-nowrap">
        {word.split('').map((ch) => {
          const color = useGradient
            ? GRADIENT_PALETTE[Math.min(charIndex, GRADIENT_PALETTE.length - 1)]
            : undefined;
          charIndex++;
          return (
            <span
              key={`${text}-c-${charIndex}`}
              className="hero-char inline-block"
              style={color ? { color } : undefined}
            >
              {ch}
            </span>
          );
        })}
        {wIdx < words.length - 1 && (
          <span className="inline-block w-[0.26em]">{'\u00A0'}</span>
        )}
      </span>
    ));
  };

  return (
    <div
      className="relative min-h-screen bg-[#f5f9fc] text-[#172334] selection:bg-[#087bae]/20 overflow-x-hidden"
      style={{ fontFamily: "'Poppins', 'Plus Jakarta Sans', system-ui, sans-serif" }}
    >
      <AmbientField />

      <FloatingNav
        onLoginClick={onLoginClick}
        onPreloadLogin={onPreloadLogin}
        isNavigatingToLogin={isNavigatingToLogin}
        logoUrl={resolvedLogo}
        companyName={profile.companyName}
        tagline={profile.tagline}
      />

      {/* SCENE 1 — Hero: Compact viewport fit */}
      <section
        id="hero"
        className="relative flex items-center pt-[72px] pb-3 overflow-hidden sm:pt-[76px] sm:pb-4"
        style={{ contain: 'layout style paint' }}
      >
        <div className="relative z-10 mx-auto grid w-full max-w-[1440px] grid-cols-1 items-center gap-4 px-3 sm:px-5 lg:grid-cols-12 lg:gap-4 lg:px-6">
          {/* LEFT: Headline & CTAs */}
          <div className="lg:col-span-6 text-left">
            <h1
              ref={heroHeadlineRef}
              className="font-bold tracking-tight leading-[1.12]"
            >
              <span className="block text-[#172334] text-[1.75rem] sm:text-5xl xl:text-[3.35rem]">
                {renderAnimatedText('ONE SCHOOL.')}
              </span>
              <span className="block mt-1 text-[#172334] text-[1.75rem] sm:text-5xl xl:text-[3.35rem]">
                {renderAnimatedText('ONE PLATFORM.')}
              </span>
              <span className="block mt-2 text-[1.45rem] sm:text-[2.3rem] xl:text-[2.7rem]">
                {renderAnimatedText('COMPLETE CONTROL.', true)}
              </span>
            </h1>

            <p className="mt-3 max-w-xl text-sm leading-relaxed text-[#64748b] sm:mt-4 sm:text-lg">
              {profile.tagline ||
                'Unify admissions, student management, attendance, academics, finance, and campus operations inside one intelligent, role-based school platform.'}
            </p>

            <div className="mt-4 flex flex-wrap items-center gap-3 sm:mt-6 sm:gap-4">
              <MagneticButton
                variant="primary"
                size="lg"
                onClick={() => scrollTo('modules')}
              >
                Explore Platform
                <ArrowRight className="h-4 w-4" />
              </MagneticButton>
              <MagneticButton
                variant="glass"
                size="lg"
                onClick={() => setShowRequestModal(true)}
              >
                <CalendarCheck className="h-4 w-4 text-[#087bae]" />
                Book a Demo
              </MagneticButton>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-[#dceaf2] pt-4 text-xs font-semibold text-[#64748b] sm:mt-6 sm:gap-6 sm:pt-4">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#087bae]" />
                <span>Role-Based Portals</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="h-1.5 w-1.5 rounded-full bg-[#18bcef]" />
                <span>13+ Integrated Modules</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="h-1.5 w-1.5 rounded-full bg-[#10b981]" />
                <span>Multi-Branch Ready</span>
              </div>
            </div>
          </div>

          {/* RIGHT: Seamless 3D Particle Sphere + Floating 3D Educational Objects */}
          <div className="relative h-[250px] sm:h-[360px] lg:col-span-6 lg:h-[420px]">
            {!reducedMotion ? (
              <Suspense fallback={null}>
                <ParticleSphere scrollProgressRef={scrollProgressRef} />
              </Suspense>
            ) : (
              <div
                className="h-full w-full"
                style={{
                  background:
                    'radial-gradient(circle at 50% 50%, rgba(24,188,239,0.18) 0%, rgba(8,123,174,0.08) 45%, transparent 72%)',
                }}
              />
            )}
          </div>
        </div>
      </section>

      {/* SCENE 2 — Attendance, Finance & Transport Feature Sections */}
      <section id="features" className="relative scroll-mt-16" style={{ contain: 'layout style paint' }}>
        <KineticManifesto />
      </section>

      {/* SCENE 3 — Interactive Module Explorer */}
      <section id="modules" className="relative scroll-mt-16" style={{ contain: 'layout style paint' }}>
        <ModuleExplorer />
      </section>

      {/* SCENE 4 — Real Pirnav Product Workspace */}
      <section id="product-showcase" className="relative scroll-mt-16" style={{ contain: 'layout style paint' }}>
        <LiveDemos />
      </section>

      {/* SCENE 5 — 3D Ecosystem Network */}
      <section id="ecosystem" className="relative px-3 py-5 sm:px-5 lg:px-6">
        <div className="mx-auto flex max-w-[1440px] flex-col items-center">
          <div className="relative z-10 max-w-3xl text-center">
            <h2 className="text-3xl font-bold tracking-tight text-[#172334] sm:text-4xl">
              The complete{' '}
              <span className="bg-gradient-to-r from-[#087bae] to-[#18bcef] bg-clip-text text-transparent">
                ecosystem.
              </span>
            </h2>
            <p className="mt-2 text-base text-[#64748b] sm:text-lg">
              Every module interconnected. Hover any node to inspect how data flows across your campus.
            </p>
          </div>

          <div className="relative mt-2 h-[260px] w-full max-w-4xl sm:h-[360px]">
            {!reducedMotion ? (
              <Suspense fallback={null}>
                <EcosystemNetwork
                  scrollProgressRef={scrollProgressRef}
                  hoveredModule={hoveredEcoModule}
                  onHoverModule={setHoveredEcoModule}
                />
              </Suspense>
            ) : (
              <div
                className="h-full w-full"
                style={{
                  background:
                    'radial-gradient(circle at 50% 50%, rgba(24,188,239,0.12) 0%, transparent 60%)',
                }}
              />
            )}
          </div>
        </div>
      </section>

      {/* SCENE 5.5 — Institutional Subscription Packages */}
      <section id="subscriptions" className="relative scroll-mt-16" style={{ contain: 'layout style paint' }}>
        <SubscriptionsShowcase
          onSelectPlan={() => onLoginClick()}
          onPreloadLogin={onPreloadLogin}
          isNavigatingToLogin={isNavigatingToLogin}
        />
      </section>

      {/* SCENE 6 — Final Convergence & Footer */}
      <section id="convergence" className="relative" style={{ contain: 'layout style paint' }}>
        <Convergence
          onLoginClick={onLoginClick}
          onPreloadLogin={onPreloadLogin}
          isNavigatingToLogin={isNavigatingToLogin}
          logoUrl={resolvedLogo}
          companyName={profile.companyName}
          tagline={profile.tagline}
          address={profile.address}
          supportEmail={profile.supportEmail}
          supportPhone={profile.supportPhone}
          websiteUrl={profile.websiteUrl}
        />
      </section>

      <RequestModal
        isOpen={showRequestModal}
        onClose={() => setShowRequestModal(false)}
        companyName={profile.companyName}
        supportEmail={profile.supportEmail}
      />
    </div>
  );
};

export default LandingExperience;
