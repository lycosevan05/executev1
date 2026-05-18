import { useEffect, useRef, useState } from 'react';

export function usePullToRefresh(onRefresh) {
  const [isRefreshing, setIsRefreshing] = useState(false);
  const touchStartRef = useRef(0);
  const containerRef = useRef(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let isDragging = false;
    let dragDistance = 0;

    const getScrollParent = (el) => {
      while (el && el !== document.body) {
        const { overflow, overflowY } = getComputedStyle(el);
        if (/auto|scroll/.test(overflow + overflowY)) return el;
        el = el.parentElement;
      }
      return window;
    };

    const handleTouchStart = (e) => {
      touchStartRef.current = e.touches[0].clientY;
      isDragging = false;
      dragDistance = 0;
    };

    const handleTouchMove = (e) => {
      const delta = e.touches[0].clientY - touchStartRef.current;

      // Only consider pull-to-refresh if pulling down
      if (delta <= 0) {
        isDragging = false;
        return;
      }

      // Check scroll position of the scrollable parent (may be <main>, not window)
      const scrollParent = getScrollParent(e.target);
      const scrollTop = (scrollParent === window || scrollParent === document.body)
        ? window.scrollY
        : scrollParent.scrollTop;

      // Also check the AppShell <main> element (first overflow-y-auto ancestor of container)
      const containerScrollParent = getScrollParent(container);
      const containerScrollTop = (containerScrollParent === window || containerScrollParent === document.body)
        ? window.scrollY
        : containerScrollParent.scrollTop;

      if (scrollTop !== 0 || containerScrollTop !== 0) {
        isDragging = false;
        return;
      }

      // At top and pulling down — activate pull-to-refresh
      isDragging = true;
      dragDistance = delta;
      e.preventDefault();
      container.style.transform = `translateY(${Math.min(dragDistance, 100)}px)`;
      container.style.opacity = String(Math.min(1, 0.95 + dragDistance / 500));
    };

    const handleTouchEnd = async () => {
      isDragging = false;
      container.style.transform = '';
      container.style.opacity = '1';

      if (dragDistance > 60) {
        setIsRefreshing(true);
        try {
          await onRefresh?.();
        } finally {
          setIsRefreshing(false);
        }
      }
    };

    container.addEventListener('touchstart', handleTouchStart, false);
    container.addEventListener('touchmove', handleTouchMove, { passive: false });
    container.addEventListener('touchend', handleTouchEnd, false);

    return () => {
      container.removeEventListener('touchstart', handleTouchStart);
      container.removeEventListener('touchmove', handleTouchMove);
      container.removeEventListener('touchend', handleTouchEnd);
    };
  }, [onRefresh]);

  return { containerRef, isRefreshing };
}