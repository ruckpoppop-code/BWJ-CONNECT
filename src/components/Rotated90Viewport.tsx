import React, { useEffect, useRef } from 'react';

interface Rotated90ViewportProps {
  children: React.ReactNode;
  theme?: 'green' | 'purple';
}

/**
 * Renders a 90-degree clockwise rotated full-screen container for portrait mobile
 * devices and translates touch gestures so vertical/horizontal scrolling matches
 * the visual orientation on Android Chrome, iOS Safari, and desktop browsers.
 */
export const Rotated90Viewport: React.FC<Rotated90ViewportProps> = ({
  children,
  theme = 'green',
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    let tracking = false;
    let startX = 0;
    let startY = 0;
    let lastX = 0;
    let lastY = 0;
    let lastMoveTime = 0;
    let velocityV = 0;
    let velocityH = 0;
    let startScrollTop = 0;
    let startScrollLeft = 0;
    let vTarget: HTMLElement = el;
    let hTarget: HTMLElement | null = null;
    let lockAxis: 'V' | 'H' | null = null;
    let rafId: number | null = null;

    const stopMomentum = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    const isInteractiveRangeOrInput = (target: EventTarget | null): boolean => {
      if (!(target instanceof HTMLElement)) return false;
      if (
        target.closest('[data-drag-active="true"]') ||
        target.closest('[data-touch-drag-mode="true"]')
      ) {
        return true;
      }
      const tag = target.tagName;
      if (tag === 'SELECT' || tag === 'OPTION' || tag === 'TEXTAREA') return true;
      if (tag === 'INPUT') {
        const inputEl = target as HTMLInputElement;
        return inputEl.type === 'range' || inputEl.type === 'number' || inputEl.type === 'text';
      }
      return false;
    };

    const resolveVerticalTarget = (target: EventTarget | null): HTMLElement => {
      if (target instanceof HTMLElement) {
        const innerV = target.closest('[data-vscroll="true"]') as HTMLElement | null;
        if (innerV && el.contains(innerV) && innerV.scrollHeight > innerV.clientHeight + 2) {
          return innerV;
        }
      }
      return el;
    };

    const onTouchStart = (e: TouchEvent) => {
      stopMomentum();
      if (e.touches.length !== 1 || isInteractiveRangeOrInput(e.target)) {
        tracking = false;
        return;
      }
      const t = e.touches[0];
      tracking = true;
      lockAxis = null;
      startX = t.clientX;
      startY = t.clientY;
      lastX = t.clientX;
      lastY = t.clientY;
      lastMoveTime = performance.now();
      velocityV = 0;
      velocityH = 0;

      vTarget = resolveVerticalTarget(e.target);
      startScrollTop = vTarget.scrollTop;

      const candidate =
        e.target instanceof HTMLElement
          ? (e.target.closest('[data-hscroll="true"]') as HTMLElement | null)
          : null;
      if (candidate && candidate.scrollWidth > candidate.clientWidth + 2) {
        hTarget = candidate;
        startScrollLeft = candidate.scrollLeft;
      } else {
        hTarget = null;
        startScrollLeft = 0;
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!tracking || e.touches.length !== 1) return;
      const t = e.touches[0];
      const dx = t.clientX - startX;
      const dy = t.clientY - startY;

      if (!lockAxis) {
        if (Math.hypot(dx, dy) < 7) return;
        if (hTarget && Math.abs(dy) > Math.abs(dx) * 1.15) {
          lockAxis = 'H';
        } else {
          lockAxis = 'V';
        }
      }

      const now = performance.now();
      const dt = Math.max(8, now - lastMoveTime);
      const stepDx = t.clientX - lastX;
      const stepDy = t.clientY - lastY;
      lastX = t.clientX;
      lastY = t.clientY;
      lastMoveTime = now;

      if (lockAxis === 'V') {
        e.preventDefault();
        vTarget.scrollTop = startScrollTop + dx;
        velocityV = (stepDx / dt) * 16;
      } else if (lockAxis === 'H' && hTarget) {
        e.preventDefault();
        hTarget.scrollLeft = startScrollLeft - dy;
        velocityH = (-stepDy / dt) * 16;
      }
    };

    const onTouchEnd = () => {
      const axis = lockAxis;
      const activeV = vTarget;
      const activeH = hTarget;
      let vVel = velocityV;
      let hVel = velocityH;

      tracking = false;
      lockAxis = null;
      hTarget = null;

      // Apply brief inertia glide only if finger moved recently
      if (performance.now() - lastMoveTime > 90) return;

      if (axis === 'V' && Math.abs(vVel) > 1.2) {
        const step = () => {
          vVel *= 0.92;
          if (Math.abs(vVel) < 0.35) {
            rafId = null;
            return;
          }
          activeV.scrollTop += vVel;
          rafId = requestAnimationFrame(step);
        };
        rafId = requestAnimationFrame(step);
      } else if (axis === 'H' && activeH && Math.abs(hVel) > 1.2) {
        const step = () => {
          hVel *= 0.92;
          if (Math.abs(hVel) < 0.35) {
            rafId = null;
            return;
          }
          activeH.scrollLeft += hVel;
          rafId = requestAnimationFrame(step);
        };
        rafId = requestAnimationFrame(step);
      }
    };

    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('touchcancel', onTouchEnd, { passive: true });

    return () => {
      stopMomentum();
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
    };
  }, []);

  return (
    <div
      className={`fixed inset-0 z-50 ${
        theme === 'purple' ? 'carbon-purple-surface' : 'carbon-black-surface'
      } text-[#F3F4F6] overflow-hidden`}
    >
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: '100dvh',
          height: '100dvw',
          transform: 'rotate(90deg) translateY(-100%)',
          transformOrigin: 'top left',
        }}
      >
        <div
          ref={scrollRef}
          className="w-full h-full overflow-y-auto overflow-x-hidden overscroll-contain p-1.5 pb-14"
          style={{
            WebkitOverflowScrolling: 'touch',
            touchAction: 'none',
            paddingTop: 'max(0.375rem, env(safe-area-inset-right))',
            paddingRight: 'max(0.375rem, env(safe-area-inset-bottom))',
            paddingBottom: 'max(3.5rem, env(safe-area-inset-left))',
            paddingLeft: 'max(0.375rem, env(safe-area-inset-top))',
          }}
        >
          {children}
        </div>
      </div>
    </div>
  );
};
