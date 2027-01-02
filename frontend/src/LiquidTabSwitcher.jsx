/**
 * Standalone Liquid Glass Floating Tab Switcher for industrial inspection.
 *
 * Supports:
 * - tone="dark" (default): standalone dark smoked-glass floating dock
 *   (rgba(14, 17, 22, 0.78), 1px solid rgba(255, 255, 255, 0.12), specular rim).
 * - tone="subtle": calm frosted fluid pill for inline light/dark bento cards.
 *
 * Architecture:
 * - Outer .lt-capsule-pos is positioned directly via 60fps critically damped spring
 *   (stiffness 480, damping 36, mass 0.75) with NO CSS transition on translate3d,
 *   so the rAF spring never fights CSS transitions.
 * - Inner .lt-capsule-lens handles tactile press & scrub magnification
 *   (scale 1.05, brightness 1.15, contrast 1.08) cleanly on pointer down/drag.
 */

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { LIQUID_SPRING, stepSpring } from './microInteractions.mjs';
import './liquidTabs.css';

export default function LiquidTabSwitcher({
  tabs = [],
  activeId,
  onTabChange,
  ariaLabel = 'Workspace switcher',
  floating = true,
  placement = 'top',
  tone = 'dark',
  className = '',
}) {
  const trackRef = useRef(null);
  const tabRefs = useRef(new Map());
  const posRef = useRef(null);

  const springRef = useRef({
    x: { position: 0, velocity: 0 },
    w: { position: 0, velocity: 0 },
    initialized: false,
    rafId: 0,
    lastTime: 0,
  });

  const dragRef = useRef({
    active: false,
    pointerId: null,
    lastEmittedId: activeId,
  });

  const [pressing, setPressing] = useState(false);
  const [hasCapsule, setHasCapsule] = useState(false);

  const prefersReducedMotion = () => {
    if (typeof window === 'undefined' || !window.matchMedia) {
      return false;
    }
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  };

  const applyCapsuleGeometry = (x, width) => {
    const posNode = posRef.current;
    if (!posNode) {
      return;
    }
    posNode.style.transform = `translate3d(${x.toFixed(2)}px, 0, 0)`;
    posNode.style.width = `${Math.max(0, width).toFixed(2)}px`;
  };

  const measureTab = (id) => {
    const track = trackRef.current;
    const node = tabRefs.current.get(id);
    if (!track || !node) {
      return null;
    }
    return { x: node.offsetLeft, width: node.offsetWidth };
  };

  const animateToTab = (id, instant = false) => {
    const state = springRef.current;
    if (state.rafId) {
      cancelAnimationFrame(state.rafId);
      state.rafId = 0;
    }

    const target = measureTab(id);
    if (!target) {
      setHasCapsule(false);
      return;
    }
    setHasCapsule(true);

    if (instant || !state.initialized || prefersReducedMotion()) {
      state.x = { position: target.x, velocity: 0 };
      state.w = { position: target.width, velocity: 0 };
      state.initialized = true;
      applyCapsuleGeometry(target.x, target.width);
      return;
    }

    state.lastTime = performance.now();
    const tick = (now) => {
      const dt = (now - state.lastTime) / 1000;
      state.lastTime = now;

      const nextX = stepSpring(state.x, target.x, dt, LIQUID_SPRING);
      const nextW = stepSpring(state.w, target.width, dt, LIQUID_SPRING);
      state.x = nextX;
      state.w = nextW;

      applyCapsuleGeometry(nextX.position, nextW.position);

      if (!nextX.settled || !nextW.settled) {
        state.rafId = requestAnimationFrame(tick);
      } else {
        state.rafId = 0;
      }
    };

    state.rafId = requestAnimationFrame(tick);
  };

  useLayoutEffect(() => {
    dragRef.current.lastEmittedId = activeId;
    animateToTab(activeId, false);
  }, [activeId, tabs.length]);

  useEffect(() => {
    const onResize = () => animateToTab(activeId, true);
    window.addEventListener('resize', onResize);

    let observer = null;
    if (typeof ResizeObserver !== 'undefined' && trackRef.current) {
      observer = new ResizeObserver(() => animateToTab(activeId, true));
      observer.observe(trackRef.current);
    }

    return () => {
      window.removeEventListener('resize', onResize);
      observer?.disconnect();
      if (springRef.current.rafId) {
        cancelAnimationFrame(springRef.current.rafId);
        springRef.current.rafId = 0;
      }
    };
  }, [activeId]);

  const findNearestTabId = (clientX) => {
    let bestId = activeId;
    let bestDist = Infinity;
    for (const tab of tabs) {
      const node = tabRefs.current.get(tab.id);
      if (!node) {
        continue;
      }
      const rect = node.getBoundingClientRect();
      if (clientX >= rect.left && clientX <= rect.right) {
        return tab.id;
      }
      const center = rect.left + rect.width / 2;
      const dist = Math.abs(clientX - center);
      if (dist < bestDist) {
        bestDist = dist;
        bestId = tab.id;
      }
    }
    return bestId;
  };

  const emitImmediate = (nextId) => {
    if (!nextId || nextId === dragRef.current.lastEmittedId) {
      return;
    }
    dragRef.current.lastEmittedId = nextId;
    onTabChange?.(nextId);
  };

  const handlePointerDown = (event) => {
    if (event.button !== 0 && event.pointerType === 'mouse') {
      return;
    }
    const track = trackRef.current;
    if (!track) {
      return;
    }
    dragRef.current.active = true;
    dragRef.current.pointerId = event.pointerId;
    setPressing(true);

    try {
      track.setPointerCapture?.(event.pointerId);
    } catch {
      // Ignore if pointer capture is unavailable.
    }

    const hitId = findNearestTabId(event.clientX);
    emitImmediate(hitId);
  };

  const handlePointerMove = (event) => {
    if (!dragRef.current.active || dragRef.current.pointerId !== event.pointerId) {
      return;
    }
    const hitId = findNearestTabId(event.clientX);
    emitImmediate(hitId);
  };

  const handlePointerEnd = (event) => {
    if (!dragRef.current.active || dragRef.current.pointerId !== event.pointerId) {
      return;
    }
    dragRef.current.active = false;
    dragRef.current.pointerId = null;
    setPressing(false);

    try {
      trackRef.current?.releasePointerCapture?.(event.pointerId);
    } catch {
      // Ignore release errors.
    }
  };

  const handleKeyDown = (event, index) => {
    if (!tabs.length) {
      return;
    }
    let nextIndex = -1;
    if (event.key === 'ArrowRight') {
      nextIndex = (index + 1) % tabs.length;
    } else if (event.key === 'ArrowLeft') {
      nextIndex = (index - 1 + tabs.length) % tabs.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = tabs.length - 1;
    }
    if (nextIndex === -1) {
      return;
    }
    event.preventDefault();
    const targetTab = tabs[nextIndex];
    emitImmediate(targetTab.id);
    tabRefs.current.get(targetTab.id)?.focus();
  };

  const toneClass =
    tone === 'subtle'
      ? 'lt-tone-subtle'
      : tone === 'adaptive'
        ? 'lt-tone-adaptive'
        : 'lt-tone-dark';

  const shellClass = [
    'lt-dock',
    toneClass,
    floating ? `lt-floating lt-floating-${placement}` : 'lt-inline',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={shellClass}>
      <div
        ref={trackRef}
        className="lt-track"
        role="tablist"
        aria-label={ariaLabel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
      >
        <div
          ref={posRef}
          aria-hidden="true"
          className="lt-capsule-pos"
          data-ready={hasCapsule ? 'true' : 'false'}
        >
          <div
            className="lt-capsule-lens"
            data-scrubbing={pressing ? 'true' : 'false'}
          />
        </div>
        {tabs.map((tab, index) => {
          const isActive = tab.id === activeId;
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              ref={(node) => {
                if (node) {
                  tabRefs.current.set(tab.id, node);
                } else {
                  tabRefs.current.delete(tab.id);
                }
              }}
              type="button"
              role="tab"
              aria-selected={isActive}
              tabIndex={isActive ? 0 : -1}
              className={'lt-tab' + (isActive ? ' is-active' : '')}
              onClick={() => emitImmediate(tab.id)}
              onKeyDown={(event) => handleKeyDown(event, index)}
            >
              {Icon && (
                <span className="lt-icon" aria-hidden="true">
                  <Icon size={15} strokeWidth={1.9} />
                </span>
              )}
              <span className="lt-label">{tab.label}</span>
              {typeof tab.badge === 'number' && tab.badge > 0 && (
                <span className="lt-badge">{tab.badge}</span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
