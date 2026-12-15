import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";

/**
 * Lightweight zero-dependency windowed list for 1,000+ skills or large memory lists.
 * Keeps DOM node count bounded (~20-30 rows) while preserving native scrollbars.
 */
export function VirtualList<T>(props: {
  items: readonly T[];
  itemHeight: number;
  overscan?: number;
  className?: string;
  scrollToIndex?: number;
  empty?: ComponentChildren;
  renderItem: (item: T, index: number) => ComponentChildren;
}) {
  const { items, itemHeight, overscan = 5, className = "kn-list", scrollToIndex, empty, renderItem } = props;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(540);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () => {
      if (el.clientHeight > 0) setViewportHeight(el.clientHeight);
    };
    measure();
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(measure);
      ro.observe(el);
    }
    window.addEventListener("resize", measure);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof scrollToIndex !== "number" || scrollToIndex < 0 || scrollToIndex >= items.length) return;
    const targetTop = scrollToIndex * itemHeight;
    const targetBottom = targetTop + itemHeight;
    const viewH = el.clientHeight || viewportHeight;
    if (targetTop < el.scrollTop || targetBottom > el.scrollTop + viewH) {
      el.scrollTop = Math.max(0, targetTop - Math.floor(viewH / 3));
      setScrollTop(el.scrollTop);
    }
  }, [scrollToIndex, itemHeight, items.length, viewportHeight]);

  // Clamp scrollTop when filter shrinks list
  const maxScroll = Math.max(0, items.length * itemHeight - viewportHeight);
  const safeScrollTop = Math.min(scrollTop, maxScroll);

  const startIdx = Math.max(0, Math.floor(safeScrollTop / itemHeight) - overscan);
  const visibleCount = Math.max(1, Math.ceil(viewportHeight / itemHeight) + overscan * 2);
  const endIdx = Math.min(items.length, startIdx + visibleCount);

  const topPad = startIdx * itemHeight;
  const bottomPad = Math.max(0, (items.length - endIdx) * itemHeight);

  return (
    <div
      ref={containerRef}
      class={className}
      style={{ gap: 0 }}
      onScroll={(e) => setScrollTop((e.currentTarget as HTMLDivElement).scrollTop)}
    >
      {items.length === 0 ? (
        empty ?? null
      ) : (
        <>
          {topPad > 0 && <div style={{ height: `${topPad}px`, flexShrink: 0 }} aria-hidden="true" />}
          {items.slice(startIdx, endIdx).map((item, idx) => renderItem(item, startIdx + idx))}
          {bottomPad > 0 && <div style={{ height: `${bottomPad}px`, flexShrink: 0 }} aria-hidden="true" />}
        </>
      )}
    </div>
  );
}
