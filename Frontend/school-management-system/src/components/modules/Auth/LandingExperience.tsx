import React, { useState, useEffect, useRef, Suspense, lazy } from 'react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { ArrowRight, Play, ShieldCheck } from 'lucide-react';
import { DEFAULT_THEME, applyThemeToDocument } from '../../../context/ThemeContext';
import { fetchCompanyProfileApi } from '../../../api/superadmin';
import { resolveMediaUrl } from '../../../utils/mediaUtils';
import { useSmoothScroll } from './landing/hooks/useSmoothScroll';
import { useReducedMotion } from './landing/hooks/useReducedMotion';
import { useScrollProgressRef } from './landing/hooks/useScrollProgress';
import { FloatingNav } from './landing/components/FloatingNav';
import { CustomCursor } from './landing/components/CustomCursor';
import { ScrollProgress } from './landing/components/ScrollProgress';
import { MagneticButton } from './landing/components/MagneticButton';
import { AmbientField } from './landing/components/AmbientField';
import { KineticManifesto } from './landing/scenes/KineticManifesto';
import { ModuleExplorer } from './landing/scenes/ModuleExplorer';
import { LiveDemos } from './landing/scenes/LiveDemos';
import { Convergence } from './landing/scenes/Convergence';
import './landing/landingAnimations.css';

gsap.registerPlugin(ScrollTrigger);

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
}

interface LandingExperienceProps {
  onLoginClick: (role?: string) => void;
}

// PeopleHRSync Ocean-Blue -> Cyan gradient palette
const GRADIENT_PALETTE = [
  '#087bae', '#0981b4', '#0a88ba', '#0b8ec0', '#0c95c6', '#0d9bcc',
  '#0ea2d2', '#10a8d8', '#11afde', '#13b5e4', '#14bbe9', '#16beec',
  '#17bfee', '#18bcef', '#18bcef', '#18bcef', '#18bcef',
];

export const LandingExperience: React.FC<LandingExperienceProps> = ({ onLoginClick }) => {
  const reducedMotion = useReducedMotion();
  const scrollProgressRef = useScrollProgressRef();
  const [hoveredEcoModule, setHoveredEcoModule] = useState<string | null>(null);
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
      {!reducedMotion && <CustomCursor />}

      <AmbientField />

      <FloatingNav
        onLoginClick={onLoginClick}
        logoUrl={resolvedLogo}
        companyName={profile.companyName}
      />

      {!reducedMotion && <ScrollProgress />}

      {/* SCENE 1 — Hero: Exact full-viewport fit */}
      <section
        id="hero"
        className="relative flex min-h-screen items-center pt-16 pb-6 overflow-hidden"
        style={{ contain: 'layout style paint' }}
      >
        <div className="relative z-10 mx-auto grid w-full max-w-[1400px] grid-cols-1 items-center gap-6 px-4 sm:px-6 lg:grid-cols-12 lg:gap-4 lg:px-8">
          {/* LEFT: Headline & CTAs */}
          <div className="lg:col-span-6 text-left">
            <h1
              ref={heroHeadlineRef}
              className="font-bold tracking-tight leading-[1.1]"
            >
              <span className="block text-[#172334] text-3xl sm:text-5xl xl:text-[3.35rem]">
                {renderAnimatedText('ONE SCHOOL.')}
              </span>
              <span className="block mt-1 text-[#172334] text-3xl sm:text-5xl xl:text-[3.35rem]">
                {renderAnimatedText('ONE PLATFORM.')}
              </span>
              <span className="block mt-2 text-2xl sm:text-[2.3rem] xl:text-[2.7rem]">
                {renderAnimatedText('COMPLETE CONTROL.', true)}
              </span>
            </h1>

            <p className="mt-6 max-w-xl text-base leading-relaxed text-[#64748b] sm:text-lg">
              {profile.tagline ||
                'Unify admissions, student management, attendance, academics, finance, and campus operations inside one intelligent, role-based school platform.'}
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-4">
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
                onClick={() => scrollTo('product-showcase')}
              >
                <Play className="h-4 w-4 text-[#087bae]" />
                Watch Demo
              </MagneticButton>
            </div>

            <div className="mt-10 flex flex-wrap items-center gap-6 border-t border-[#dceaf2] pt-6 text-xs font-semibold text-[#64748b]">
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
          <div className="relative h-[380px] sm:h-[460px] lg:col-span-6 lg:h-[560px]">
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
      <section className="relative" style={{ contain: 'layout style paint' }}>
        <KineticManifesto />
      </section>

      {/* SCENE 3 — Interactive Module Explorer */}
      <section id="modules" className="relative" style={{ contain: 'layout style paint' }}>
        <ModuleExplorer />
      </section>

      {/* SCENE 4 — Real Pirnav Product Workspace */}
      <section id="product-showcase" className="relative" style={{ contain: 'layout style paint' }}>
        <LiveDemos />
      </section>

      {/* SCENE 5 — 3D Ecosystem Network */}
      <section id="ecosystem" className="relative h-[80vh]">
        <div className="sticky top-0 flex h-[80vh] flex-col items-center justify-center overflow-hidden">
          <div className="relative z-10 mb-6 max-w-3xl px-6 text-center">
            <h2 className="text-3xl font-bold tracking-tight text-[#172334] sm:text-4xl">
              The complete{' '}
              <span className="bg-gradient-to-r from-[#087bae] to-[#18bcef] bg-clip-text text-transparent">
                ecosystem.
              </span>
            </h2>
            <p className="mt-3 text-base text-[#64748b] sm:text-lg">
              Every module interconnected. Hover any node to inspect how data flows across your campus.
            </p>
          </div>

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
              className="absolute inset-0"
              style={{
                background:
                  'radial-gradient(circle at 50% 50%, rgba(24,188,239,0.12) 0%, transparent 60%)',
              }}
            />
          )}
        </div>
      </section>

      {/* SCENE 6 — Final Convergence & Footer */}
      <section id="convergence" className="relative" style={{ contain: 'layout style paint' }}>
        <Convergence
          onLoginClick={onLoginClick}
          logoUrl={resolvedLogo}
          companyName={profile.companyName}
        />
      </section>
    </div>
  );
};

export default LandingExperience;
