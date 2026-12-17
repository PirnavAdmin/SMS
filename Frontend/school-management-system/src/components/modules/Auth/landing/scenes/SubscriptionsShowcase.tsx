import React, { useState, useEffect, useRef, useCallback, memo } from 'react';
import {
  Check,
  Sparkles,
  Users,
  Building2,
  Briefcase,
  ShieldCheck,
  ArrowRight,
  Layers,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { PackagePlan, fetchPackagesApi } from '../../../../../api/superadmin';

interface SubscriptionsShowcaseProps {
  onSelectPlan?: () => void;
  onPreloadLogin?: () => void;
  isNavigatingToLogin?: boolean;
}

export const SubscriptionsShowcase: React.FC<SubscriptionsShowcaseProps> = memo(({
  onSelectPlan,
  onPreloadLogin,
  isNavigatingToLogin = false,
}) => {
  const [packages, setPackages] = useState<PackagePlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [billingCycle, setBillingCycle] = useState<'Monthly' | 'Yearly'>('Monthly');
  const [activeIndex, setActiveIndex] = useState(0);
  const carouselRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let mounted = true;

    const loadPackages = () => {
      fetchPackagesApi()
        .then((data) => {
          if (mounted && Array.isArray(data)) {
            setPackages(data);
          }
        })
        .catch(() => {})
        .finally(() => {
          if (mounted) setLoading(false);
        });
    };

    loadPackages();

    const handlePackagesUpdated = (e: Event) => {
      const customEvent = e as CustomEvent<PackagePlan[]>;
      if (Array.isArray(customEvent?.detail)) {
        setPackages(customEvent.detail);
      } else {
        loadPackages();
      }
    };

    window.addEventListener('packages_updated', handlePackagesUpdated);
    return () => {
      mounted = false;
      window.removeEventListener('packages_updated', handlePackagesUpdated);
    };
  }, []);

  const activePackages = packages.filter(
    (pkg) => (pkg.status || 'Active').toLowerCase() !== 'inactive',
  );
  const useCarousel = activePackages.length > 3;

  const handleCarouselScroll = useCallback(() => {
    const el = carouselRef.current;
    if (!el || !activePackages.length) return;
    const cardWidth = el.scrollWidth / activePackages.length;
    if (cardWidth > 0) {
      const idx = Math.round(el.scrollLeft / cardWidth);
      setActiveIndex(Math.max(0, Math.min(idx, activePackages.length - 1)));
    }
  }, [activePackages.length]);

  const scrollToIndex = (index: number) => {
    const el = carouselRef.current;
    if (!el || !activePackages.length) return;
    const clamped = Math.max(0, Math.min(index, activePackages.length - 1));
    const cardWidth = el.scrollWidth / activePackages.length;
    el.scrollTo({ left: clamped * cardWidth, behavior: 'smooth' });
    setActiveIndex(clamped);
  };

  return (
    <div className="relative overflow-hidden px-3 py-5 sm:px-5 sm:py-6 lg:px-6">
      <div className="mx-auto max-w-[1440px]">
        {/* Section Header */}
        <div className="mx-auto max-w-3xl text-center">
          <div className="mb-2.5 inline-flex items-center gap-1.5 rounded-full border border-[#d9e7f0] bg-[#e5f5fc] px-3.5 py-1 text-[11px] font-semibold text-[#087bae]">
            <Sparkles className="h-3 w-3 text-[#087bae]" />
            Institutional Subscription Plans
          </div>

          <h2 className="text-2xl font-bold tracking-tight text-[#172334] sm:text-3xl">
            Flexible{' '}
            <span className="bg-gradient-to-r from-[#087bae] to-[#18bcef] bg-clip-text text-transparent">
              Subscription Plans
            </span>{' '}
            for Every Institution
          </h2>

          <p className="mt-2 text-sm text-[#64748b] sm:text-base">
            Transparent SaaS tiers tailored for independent schools and multi-branch educational institutions.
          </p>

          {/* Monthly / Yearly Toggle */}
          <div className="mt-4 flex items-center justify-center">
            <div className="inline-flex items-center rounded-full border border-[#dceaf2] bg-white p-1 shadow-[0_2px_8px_rgba(15,23,42,0.04)]">
              <button
                type="button"
                onClick={() => setBillingCycle('Monthly')}
                className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                  billingCycle === 'Monthly'
                    ? 'bg-[#087bae] text-white shadow-[0_4px_12px_rgba(8,123,174,0.22)]'
                    : 'text-[#64748b] hover:text-[#172334]'
                }`}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => setBillingCycle('Yearly')}
                className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                  billingCycle === 'Yearly'
                    ? 'bg-[#087bae] text-white shadow-[0_4px_12px_rgba(8,123,174,0.22)]'
                    : 'text-[#64748b] hover:text-[#172334]'
                }`}
              >
                <span>Yearly</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide ${
                    billingCycle === 'Yearly'
                      ? 'bg-white/20 text-white'
                      : 'bg-emerald-500/15 text-emerald-600'
                  }`}
                >
                  Save 20%
                </span>
              </button>
            </div>
          </div>
        </div>

        {/* Loading / Empty / Cards */}
        {loading ? (
          <div className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="h-[340px] animate-pulse rounded-2xl border border-[#dceaf2] bg-white/80 p-5"
              />
            ))}
          </div>
        ) : activePackages.length === 0 ? (
          <div className="mx-auto mt-6 flex max-w-xl flex-col items-center justify-center rounded-2xl border border-dashed border-[#dceaf2] bg-white/90 p-8 text-center">
            <div className="mb-2.5 flex h-11 w-11 items-center justify-center rounded-xl bg-[#e5f5fc] text-[#087bae]">
              <Layers className="h-5 w-5" />
            </div>
            <h3 className="text-base font-bold text-[#172334]">
              Subscription Packages Coming Soon
            </h3>
            <p className="mt-1 text-xs text-[#64748b]">
              Contact our team or sign in to configure institutional subscription tiers.
            </p>
          </div>
        ) : (
          <>
            <div
              ref={useCarousel ? carouselRef : undefined}
              onScroll={useCarousel ? handleCarouselScroll : undefined}
              className={
                useCarousel
                  ? 'mt-6 flex gap-5 overflow-x-auto scroll-smooth snap-x snap-mandatory py-2 px-1 [&::-webkit-scrollbar]:hidden'
                  : `mt-6 grid gap-5 items-stretch ${
                      activePackages.length === 1
                        ? 'mx-auto max-w-sm grid-cols-1'
                        : activePackages.length === 2
                          ? 'mx-auto max-w-3xl grid-cols-1 md:grid-cols-2'
                          : 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3'
                    }`
              }
              style={useCarousel ? { scrollbarWidth: 'none', msOverflowStyle: 'none' } : undefined}
            >
              {activePackages.map((pkg) => {
                const isMonthly = billingCycle === 'Monthly';
                const price = isMonthly
                  ? pkg.monthlyPrice > 0
                    ? pkg.monthlyPrice
                    : Math.round((pkg.yearlyPrice || 0) / 12)
                  : pkg.yearlyPrice > 0
                    ? pkg.yearlyPrice
                    : (pkg.monthlyPrice || 0) * 12;
                const cycleLabel = isMonthly ? '/monthly' : '/yearly';

                return (
                  <div
                    key={pkg.id || pkg.name}
                    className={`${
                      useCarousel
                        ? 'w-[88%] sm:w-[calc((100%-1.25rem)/2)] lg:w-[calc((100%-2.5rem)/3)] shrink-0 snap-start'
                        : ''
                    } group relative flex flex-col justify-between rounded-2xl border-2 bg-white p-4 sm:p-5 transition-all duration-300 hover:-translate-y-1 ${
                      pkg.isPopular
                        ? 'border-[#087bae] shadow-[0_10px_28px_rgba(8,123,174,0.13)] ring-2 ring-[#18bcef]/15 hover:ring-[#18bcef]/30 hover:shadow-[0_14px_34px_rgba(8,123,174,0.22)]'
                        : 'border-[#dceaf2] shadow-[0_4px_16px_rgba(15,23,42,0.05)] hover:border-[#087bae] hover:ring-2 hover:ring-[#18bcef]/20 hover:shadow-[0_12px_30px_rgba(8,123,174,0.16)]'
                    }`}
                  >
                    <div>
                      {/* Title */}
                      <h3 className="truncate text-lg font-bold tracking-tight text-[#172334]" title={pkg.name}>
                        {pkg.name}
                      </h3>

                      {/* Price Block */}
                      <div className="my-2.5 border-y border-[#eef4f8] py-2.5">
                        <div className="flex items-baseline gap-1">
                          <span className="text-2xl font-extrabold tracking-tight text-[#172334] sm:text-3xl">
                            ₹{Number(price).toLocaleString('en-IN')}
                          </span>
                          <span className="text-xs font-semibold text-[#64748b]">{cycleLabel}</span>
                        </div>
                        {!isMonthly && pkg.monthlyPrice > 0 && (
                          <p className="mt-0.5 text-[10.5px] font-semibold text-emerald-600">
                            Annual billing savings applied
                          </p>
                        )}
                      </div>

                      {/* Capacity Specs */}
                      <div className="mb-3 grid grid-cols-1 gap-1.5 text-[10.5px] min-[380px]:grid-cols-2">
                        <div className="flex items-center gap-1.5 rounded-lg border border-[#e6eff5] bg-[#f5f9fc] px-2 py-1.5">
                          <Users className="h-3.5 w-3.5 shrink-0 text-[#087bae]" />
                          <span className="truncate font-semibold text-[#172334]">
                            {pkg.maxStudents > 0
                              ? `Up to ${pkg.maxStudents.toLocaleString('en-IN')} Students`
                              : 'Unlimited Students'}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 rounded-lg border border-[#e6eff5] bg-[#f5f9fc] px-2 py-1.5">
                          <Building2 className="h-3.5 w-3.5 shrink-0 text-[#18bcef]" />
                          <span className="truncate font-semibold text-[#172334]">
                            {pkg.maxBranches > 1
                              ? `${pkg.maxBranches} Campuses`
                              : pkg.maxBranches === 1
                                ? '1 Campus'
                                : 'Unlimited Campuses'}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 rounded-lg border border-[#e6eff5] bg-[#f5f9fc] px-2 py-1.5">
                          <Briefcase className="h-3.5 w-3.5 shrink-0 text-[#0284c7]" />
                          <span className="truncate font-semibold text-[#172334]">
                            {pkg.maxStaff > 0 ? `${pkg.maxStaff} Staff` : 'Unlimited Staff'}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 rounded-lg border border-[#e6eff5] bg-[#f5f9fc] px-2 py-1.5">
                          <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                          <span className="truncate font-semibold text-[#172334]">
                            {pkg.storageGb ? `${pkg.storageGb} GB Cloud` : 'Cloud Storage'}
                          </span>
                        </div>
                      </div>

                      {/* Features List */}
                      <div className="mb-3">
                        <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-[#94a3b8]">
                          Included Modules
                        </div>
                        <ul className="max-h-[155px] space-y-1.5 overflow-y-auto pr-1">
                          {pkg.features?.map((feat, idx) => (
                            <li key={idx} className="flex items-start gap-2 text-xs text-[#475569]">
                              <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                              <span className="leading-snug">{feat}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>

                    {/* CTA */}
                    <div className="mt-auto border-t border-[#eef4f8] pt-3">
                      <button
                        type="button"
                        disabled={isNavigatingToLogin}
                        onMouseEnter={() => onPreloadLogin?.()}
                        onClick={(e) => {
                          e.preventDefault();
                          onSelectPlan?.();
                        }}
                        className={`inline-flex min-h-[38px] w-full items-center justify-center gap-2 rounded-full border px-4 py-2 text-xs font-semibold transition-all duration-200 ease-out group-hover:-translate-y-0.5 active:scale-[0.97] disabled:pointer-events-none disabled:opacity-80 cursor-pointer ${
                          pkg.isPopular
                            ? 'border-transparent bg-gradient-to-br from-[#087bae] to-[#18bcef] text-white shadow-[0_4px_12px_rgba(8,123,174,0.26)] group-hover:shadow-[0_8px_20px_rgba(8,123,174,0.36)] group-hover:brightness-105'
                            : 'border-[#d9e7f0] bg-[#e5f5fc] text-[#087bae] group-hover:border-transparent group-hover:bg-gradient-to-br group-hover:from-[#087bae] group-hover:to-[#18bcef] group-hover:text-white group-hover:shadow-[0_8px_18px_rgba(8,123,174,0.3)]'
                        }`}
                      >
                        <span>Choose {pkg.name}</span>
                        {isNavigatingToLogin ? (
                          <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current/35 border-t-current" />
                        ) : (
                          <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Carousel Controls — only shown when more than 3 packages */}
            {useCarousel && (
              <div className="mt-4 flex items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => scrollToIndex(activeIndex - 1)}
                  disabled={activeIndex === 0}
                  aria-label="Previous subscription plan"
                  className="rounded-full border border-[#dceaf2] bg-white p-1.5 text-[#64748b] shadow-sm transition-colors hover:border-[#087bae] hover:text-[#087bae] disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <div className="flex items-center gap-1.5">
                  {activePackages.map((pkg, idx) => (
                    <button
                      key={pkg.id || idx}
                      type="button"
                      onClick={() => scrollToIndex(idx)}
                      aria-label={`Go to plan ${idx + 1}`}
                      className={`h-2 rounded-full transition-all duration-300 cursor-pointer ${
                        activeIndex === idx ? 'w-5 bg-[#087bae]' : 'w-2 bg-[#cbd5e1] hover:bg-[#94a3b8]'
                      }`}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => scrollToIndex(activeIndex + 1)}
                  disabled={activeIndex >= activePackages.length - 1}
                  aria-label="Next subscription plan"
                  className="rounded-full border border-[#dceaf2] bg-white p-1.5 text-[#64748b] shadow-sm transition-colors hover:border-[#087bae] hover:text-[#087bae] disabled:opacity-40 cursor-pointer"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
});
