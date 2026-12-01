import React, { useState, useRef, useEffect, memo } from 'react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { MODULES, type ModuleInfo, MODULE_CATEGORIES } from '../data/modules';
import { GlassCard } from '../components/GlassCard';
import { X } from 'lucide-react';
import { useReducedMotion } from '../hooks/useReducedMotion';

gsap.registerPlugin(ScrollTrigger);

interface ModuleExplorerProps {
  onModuleClick?: (mod: ModuleInfo) => void;
}

export const ModuleExplorer: React.FC<ModuleExplorerProps> = memo(() => {
  const [selectedModule, setSelectedModule] = useState<ModuleInfo | null>(null);
  const [activeCategory, setActiveCategory] = useState<string>('all');
  const containerRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();

  const baseModules = MODULES.slice(0, 12);
  const filtered =
    activeCategory === 'all'
      ? baseModules
      : baseModules.filter((m) => m.category === activeCategory);

  useEffect(() => {
    if (reduced || !containerRef.current) return;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        '.module-header',
        { y: 28, opacity: 0 },
        {
          y: 0,
          opacity: 1,
          duration: 0.65,
          ease: 'power3.out',
          scrollTrigger: {
            trigger: containerRef.current,
            start: 'top 80%',
            toggleActions: 'play none none reverse',
          },
        },
      );
    }, containerRef);

    return () => ctx.revert();
  }, [reduced]);

  useEffect(() => {
    if (reduced || !gridRef.current) return;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        '.module-hex',
        { y: 24, opacity: 0 },
        {
          y: 0,
          opacity: 1,
          duration: 0.45,
          stagger: 0.035,
          ease: 'power3.out',
          clearProps: 'transform',
          scrollTrigger: {
            trigger: gridRef.current,
            start: 'top 85%',
            toggleActions: 'play none none reverse',
          },
        },
      );
    }, gridRef);

    return () => ctx.revert();
  }, [reduced, activeCategory]);

  return (
    <div ref={containerRef} className="relative overflow-hidden px-4 py-8 sm:px-8 lg:px-14">
      {/* Section header */}
      <div className="module-header relative z-10 mx-auto max-w-3xl text-center">
        <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-[#d9e7f0] bg-[#e5f5fc] px-4 py-1.5 text-xs font-semibold text-[#087bae]">
          <span className="h-1.5 w-1.5 rounded-full bg-[#087bae]" />
          Complete Platform
        </div>
        <h2 className="text-3xl font-bold tracking-tight text-[#172334] sm:text-4xl">
          Every module.{' '}
          <span className="bg-gradient-to-r from-[#087bae] to-[#18bcef] bg-clip-text text-transparent">
            Connected.
          </span>
        </h2>
        <p className="mt-3 text-base text-[#64748b] sm:text-lg">
          12 integrated modules powering every aspect of school operations
        </p>
      </div>

      {/* Category filter tabs */}
      <div className="relative z-10 mt-6 flex flex-wrap items-center justify-center gap-2 sm:mt-8">
        <button
          type="button"
          className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all cursor-pointer sm:px-5 sm:py-2 sm:text-sm ${
            activeCategory === 'all'
              ? 'bg-[#087bae] text-white shadow-[0_4px_12px_rgba(8,123,174,0.22)]'
              : 'border border-[#dceaf2] bg-white text-[#64748b] hover:border-[#087bae]/40 hover:text-[#172334]'
          }`}
          onClick={() => setActiveCategory('all')}
        >
          All
        </button>
        {MODULE_CATEGORIES.map((cat) => (
          <button
            key={cat.id}
            type="button"
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all cursor-pointer sm:px-5 sm:py-2 sm:text-sm ${
              activeCategory === cat.id
                ? 'bg-[#087bae] text-white shadow-[0_4px_12px_rgba(8,123,174,0.22)]'
                : 'border border-[#dceaf2] bg-white text-[#64748b] hover:border-[#087bae]/40 hover:text-[#172334]'
            }`}
            onClick={() => setActiveCategory(cat.id)}
          >
            <span
              className="mr-2 inline-block h-2 w-2 rounded-full"
              style={{ backgroundColor: activeCategory === cat.id ? '#ffffff' : cat.color }}
            />
            {cat.label}
          </button>
        ))}
      </div>

      {/* Module grid: adapts columns to filtered count so tabs never leave trailing gaps */}
      <div
        ref={gridRef}
        className={`relative z-10 mx-auto mt-8 grid grid-cols-1 items-stretch gap-4 ${
          filtered.length === 1
            ? 'max-w-sm'
            : filtered.length === 2
              ? 'max-w-3xl md:grid-cols-2'
              : filtered.length === 3
                ? 'max-w-5xl md:grid-cols-2 lg:grid-cols-3'
                : 'max-w-6xl md:grid-cols-2 lg:grid-cols-4'
        }`}
      >
        {filtered.map((mod) => {
          const Icon = mod.icon;
          return (
            <div key={mod.id} className="module-hex h-full">
              <GlassCard
                tilt
                glow={mod.color}
                onClick={() => setSelectedModule(mod)}
                className="group flex h-full flex-col p-5 transition-all duration-300 hover:border-[#087bae]/40"
              >
                <div
                  className="mb-3.5 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
                  style={{
                    backgroundColor: '#e5f5fc',
                    border: '1px solid #d9e7f0',
                  }}
                >
                  <Icon
                    className="h-5 w-5 transition-transform duration-300 group-hover:scale-110"
                    style={{ color: mod.color }}
                  />
                </div>

                <h3 className="text-base font-semibold leading-snug text-[#172334]">{mod.name}</h3>

                <p className="mt-2 flex-1 text-sm leading-relaxed text-[#64748b] line-clamp-3">
                  {mod.description}
                </p>

                <div className="mt-auto flex items-center gap-1.5 pt-4">
                  {mod.connections.slice(0, 4).map((cid) => {
                    const connected = MODULES.find((m) => m.id === cid);
                    if (!connected) return null;
                    return (
                      <div
                        key={cid}
                        className="h-1.5 w-1.5 rounded-full"
                        style={{ backgroundColor: connected.color }}
                        title={connected.name}
                      />
                    );
                  })}
                  <span className="ml-1 text-[11px] font-medium text-[#64748b]">
                    {mod.connections.length} linked
                  </span>
                </div>
              </GlassCard>
            </div>
          );
        })}
      </div>

      {selectedModule && (
        <ModuleDetailPanel
          mod={selectedModule}
          onClose={() => setSelectedModule(null)}
        />
      )}
    </div>
  );
});

const ModuleDetailPanel: React.FC<{ mod: ModuleInfo; onClose: () => void }> = ({
  mod,
  onClose,
}) => {
  const panelRef = useRef<HTMLDivElement>(null);
  const Icon = mod.icon;

  useEffect(() => {
    if (!panelRef.current) return;
    gsap.fromTo(
      panelRef.current,
      { opacity: 0, scale: 0.95, y: 20 },
      { opacity: 1, scale: 1, y: 0, duration: 0.35, ease: 'power3.out' },
    );

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [onClose]);

  const connectedModules = mod.connections
    .map((cid) => MODULES.find((m) => m.id === cid))
    .filter(Boolean) as ModuleInfo[];

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 backdrop-blur-sm bg-[#0f172a]/40"
      onClick={onClose}
    >
      <div
        ref={panelRef}
        className="relative max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#dceaf2] bg-white p-5 shadow-[0_20px_50px_rgba(15,23,42,0.16)] sm:p-8"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className="absolute right-3 top-3 rounded-full p-2 text-[#64748b] transition-colors hover:bg-[#f0f9fd] hover:text-[#172334] cursor-pointer sm:right-4 sm:top-4"
          onClick={onClose}
          aria-label="Close module details"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="flex flex-col items-start gap-3.5 pr-8 sm:flex-row sm:gap-5">
          <div
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl sm:h-14 sm:w-14"
            style={{
              background: mod.gradient,
              boxShadow: '0 8px 20px -6px rgba(8, 123, 174, 0.35)',
            }}
          >
            <Icon className="h-6 w-6 text-white sm:h-7 sm:w-7" />
          </div>
          <div>
            <h3 className="text-xl font-bold text-[#172334] sm:text-2xl">{mod.name}</h3>
            <p className="mt-1 text-xs text-[#64748b] sm:text-sm">{mod.description}</p>
          </div>
        </div>

        <div className="mt-8">
          <h4 className="mb-4 text-xs font-semibold uppercase tracking-widest text-[#64748b]">
            Key Features
          </h4>
          <div className="grid gap-3 sm:grid-cols-2">
            {mod.features.map((f, i) => (
              <div
                key={i}
                className="flex items-start gap-3 rounded-xl border border-[#dceaf2] bg-[#f5f9fc] p-4"
              >
                <span
                  className="mt-1.5 block h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: mod.color }}
                />
                <span className="text-sm text-[#172334]">{f}</span>
              </div>
            ))}
          </div>
        </div>

        {connectedModules.length > 0 && (
          <div className="mt-8">
            <h4 className="mb-4 text-xs font-semibold uppercase tracking-widest text-[#64748b]">
              Connected Modules
            </h4>
            <div className="flex flex-wrap gap-2">
              {connectedModules.map((cm) => {
                const CmIcon = cm.icon;
                return (
                  <div
                    key={cm.id}
                    className="flex items-center gap-2 rounded-full border border-[#d9e7f0] bg-[#f0f9fd] px-4 py-2"
                  >
                    <CmIcon className="h-3.5 w-3.5" style={{ color: cm.color }} />
                    <span className="text-xs font-semibold text-[#172334]">
                      {cm.name}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
