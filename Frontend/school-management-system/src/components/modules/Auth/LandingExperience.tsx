import React, { useState, useEffect, useRef, Suspense, lazy } from 'react';
import { ArrowRight, CalendarCheck, ShieldCheck } from 'lucide-react';
import { DEFAULT_THEME, applyThemeToDocument } from '../../../context/ThemeContext';
import { fetchCompanyProfileApi } from '../../../api/superadmin';
import { resolveMediaUrl } from '../../../utils/mediaUtils';
import { applyPlatformBranding } from '../../../utils/brandingUtils';
import { useSmoothScroll } from './landing/hooks/useSmoothScroll';
import { useReducedMotion } from './landing/hooks/useReducedMotion';
import { useScrollProgressRef } from './landing/hooks/useScrollProgress';
import { FloatingNav } from './landing/components/FloatingNav';
import { MagneticButton } from './landing/components/MagneticButton';
import { AmbientField } from './landing/components/AmbientField';
import { LoadingSpinner } from '../../common/LoadingSpinner';
import './landing/landingAnimations.css';

const RequestModal = lazy(() =>
  import('./landing/components/RequestModal').then((m) => ({ default: m.RequestModal })),
);
const KineticManifesto = lazy(() =>
  import('./landing/scenes/KineticManifesto').then((m) => ({ default: m.KineticManifesto })),
);
const ModuleExplorer = lazy(() =>
  import('./landing/scenes/ModuleExplorer').then((m) => ({ default: m.ModuleExplorer })),
);
const LiveDemos = lazy(() =>
  import('./landing/scenes/LiveDemos').then((m) => ({ default: m.LiveDemos })),
);
const SubscriptionsShowcase = lazy(() =>
  import('./landing/scenes/SubscriptionsShowcase').then((m) => ({ default: m.SubscriptionsShowcase })),
);
const Convergence = lazy(() =>
  import('./landing/scenes/Convergence').then((m) => ({ default: m.Convergence })),
);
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

export const LandingExperience: React.FC<LandingExperienceProps> = ({
  onLoginClick,
  onPreloadLogin,
  isNavigatingToLogin = false,
}) => {
  const reducedMotion = useReducedMotion();
  const scrollProgressRef = useScrollProgressRef();
  const [hoveredEcoModule, setHoveredEcoModule] = useState<string | null>(null);
  const [showRequestModal, setShowRequestModal] = useState(false);
  const [heroSceneReady, setHeroSceneReady] = useState(false);
  const [belowFoldReady, setBelowFoldReady] = useState(false);
  const [ecosystemNearViewport, setEcosystemNearViewport] = useState(false);
  const [pageHidden, setPageHidden] = useState(() =>
    typeof document !== 'undefined' ? document.hidden : false,
  );
  const ecosystemRef = useRef<HTMLElement>(null);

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
            applyPlatformBranding(data.companyName, data.logoUrl);
          }
        })
        .catch(() => {});
    };

    loadProfile();
    window.addEventListener('superadmin_profile_updated', loadProfile);
    window.addEventListener('company_profile_updated', loadProfile);
    window.addEventListener('platform_branding_updated', loadProfile);
    return () => {
      mounted = false;
      window.removeEventListener('superadmin_profile_updated', loadProfile);
      window.removeEventListener('company_profile_updated', loadProfile);
      window.removeEventListener('platform_branding_updated', loadProfile);
    };
  }, []);

  useEffect(() => {
    let foldTimer: number | undefined;
    if (reducedMotion) {
      setHeroSceneReady(true);
      setBelowFoldReady(true);
      return;
    }

    let rafId = 0;
    let timerId: number | undefined;
    rafId = requestAnimationFrame(() => {
      timerId = window.setTimeout(() => {
        setHeroSceneReady(true);
      }, 35);
      foldTimer = window.setTimeout(() => {
        setBelowFoldReady(true);
      }, 120);
    });

    return () => {
      cancelAnimationFrame(rafId);
      if (timerId !== undefined) clearTimeout(timerId);
      if (foldTimer !== undefined) clearTimeout(foldTimer);
    };
  }, [reducedMotion]);

  useEffect(() => {
    const el = ecosystemRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setEcosystemNearViewport(true);
      return;
    }
    const obs = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setEcosystemNearViewport(true);
          obs.disconnect();
        }
      },
      { rootMargin: '450px' },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    const onVis = () => setPageHidden(document.hidden);
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  const resolvedLogo = profile.logoUrl ? resolveMediaUrl(profile.logoUrl) : '';

  const scrollTo = (id: string) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div
      className={`relative min-h-screen bg-[#f5f9fc] text-[#172334] selection:bg-[#087bae]/20 overflow-x-hidden ${
        pageHidden ? 'pirnav-anim-paused' : ''
      }`}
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
            <h1 className="font-bold tracking-tight leading-[1.12]">
              <span
                className="pirnav-hero-line block text-[#172334] text-[1.75rem] sm:text-5xl xl:text-[3.35rem]"
                style={!reducedMotion ? { animationDelay: '0ms' } : undefined}
              >
                ONE SCHOOL.
              </span>
              <span
                className="pirnav-hero-line block mt-1 text-[#172334] text-[1.75rem] sm:text-5xl xl:text-[3.35rem]"
                style={!reducedMotion ? { animationDelay: '75ms' } : undefined}
              >
                ONE PLATFORM.
              </span>
              <span
                className="pirnav-hero-line block mt-2 bg-gradient-to-r from-[#087bae] to-[#18bcef] bg-clip-text text-transparent text-[1.45rem] sm:text-[2.3rem] xl:text-[2.7rem]"
                style={!reducedMotion ? { animationDelay: '150ms' } : undefined}
              >
                COMPLETE CONTROL.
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
              heroSceneReady ? (
                <Suspense fallback={null}>
                  <ParticleSphere scrollProgressRef={scrollProgressRef} />
                </Suspense>
              ) : (
                <div
                  className="h-full w-full pointer-events-none"
                  style={{
                    background:
                      'radial-gradient(circle at 50% 50%, rgba(24,188,239,0.12) 0%, rgba(8,123,174,0.04) 45%, transparent 72%)',
                  }}
                />
              )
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
      <section
        id="features"
        className="relative scroll-mt-16"
        style={{ contain: 'layout style paint', minHeight: belowFoldReady ? undefined : '620px' }}
      >
        {belowFoldReady && (
          <Suspense fallback={<div className="min-h-[620px] flex items-center justify-center"><LoadingSpinner text="Loading..." /></div>}>
            <KineticManifesto />
          </Suspense>
        )}
      </section>

      {/* SCENE 3 — Interactive Module Explorer */}
      <section
        id="modules"
        className="relative scroll-mt-16"
        style={{ contain: 'layout style paint', minHeight: belowFoldReady ? undefined : '620px' }}
      >
        {belowFoldReady && (
          <Suspense fallback={<div className="min-h-[620px] flex items-center justify-center"><LoadingSpinner text="Loading..." /></div>}>
            <ModuleExplorer />
          </Suspense>
        )}
      </section>

      {/* SCENE 4 — Real Pirnav Product Workspace */}
      <section
        id="product-showcase"
        className="relative scroll-mt-16"
        style={{ contain: 'layout style paint', minHeight: belowFoldReady ? undefined : '620px' }}
      >
        {belowFoldReady && (
          <Suspense fallback={<div className="min-h-[620px] flex items-center justify-center"><LoadingSpinner text="Loading..." /></div>}>
            <LiveDemos />
          </Suspense>
        )}
      </section>

      {/* SCENE 5 — 3D Ecosystem Network */}
      <section ref={ecosystemRef} id="ecosystem" className="relative px-3 py-5 sm:px-5 lg:px-6">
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
              ecosystemNearViewport ? (
                <Suspense fallback={null}>
                  <EcosystemNetwork
                    scrollProgressRef={scrollProgressRef}
                    hoveredModule={hoveredEcoModule}
                    onHoverModule={setHoveredEcoModule}
                  />
                </Suspense>
              ) : (
                <div
                  className="h-full w-full pointer-events-none"
                  style={{
                    background:
                      'radial-gradient(circle at 50% 50%, rgba(24,188,239,0.12) 0%, transparent 60%)',
                  }}
                />
              )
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
        {belowFoldReady && (
          <Suspense fallback={null}>
            <SubscriptionsShowcase
              onSelectPlan={() => onLoginClick()}
              onPreloadLogin={onPreloadLogin}
              isNavigatingToLogin={isNavigatingToLogin}
            />
          </Suspense>
        )}
      </section>

      {/* SCENE 6 — Final Convergence & Footer */}
      <section id="convergence" className="relative" style={{ contain: 'layout style paint' }}>
        {belowFoldReady && (
          <Suspense fallback={null}>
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
          </Suspense>
        )}
      </section>

      {showRequestModal && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/35 backdrop-blur-xs">
              <LoadingSpinner fullScreen text="Loading..." />
            </div>
          }
        >
          <RequestModal
            isOpen={showRequestModal}
            onClose={() => setShowRequestModal(false)}
            companyName={profile.companyName}
            supportEmail={profile.supportEmail}
          />
        </Suspense>
      )}
    </div>
  );
};

export default LandingExperience;
