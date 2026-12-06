import { useEffect, useRef, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';

interface BottomSheetProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}

function isInteractiveTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(
    target.closest('button, a, input, textarea, select, [role="button"]')
  );
}

export function BottomSheet({
  isOpen,
  onClose,
  title,
  children,
}: BottomSheetProps) {
  const [dragY, setDragY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const contentRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    pointerId: number;
    startY: number;
    startTime: number;
    fromHandle: boolean;
    active: boolean;
  } | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setDragY(0);
      setIsDragging(false);
      dragRef.current = null;
      return;
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const beginHandleDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isInteractiveTarget(e.target)) return;
    dragRef.current = {
      pointerId: e.pointerId,
      startY: e.clientY,
      startTime: performance.now(),
      fromHandle: true,
      active: true,
    };
    setIsDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const beginContentDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isInteractiveTarget(e.target)) return;
    const scrollTop = contentRef.current?.scrollTop ?? 0;
    if (scrollTop > 0) return;
    dragRef.current = {
      pointerId: e.pointerId,
      startY: e.clientY,
      startTime: performance.now(),
      fromHandle: false,
      active: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    const dy = e.clientY - drag.startY;

    if (!drag.active) {
      const scrollTop = contentRef.current?.scrollTop ?? 0;
      if (dy > 8 && scrollTop <= 0) {
        drag.active = true;
        drag.startY = e.clientY;
        drag.startTime = performance.now();
        setIsDragging(true);
      } else if (dy < -4) {
        // User is scrolling sheet content upward
        dragRef.current = null;
      }
      return;
    }

    setDragY(Math.max(0, dy));
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    const wasActive = drag.active;
    const dy = Math.max(0, e.clientY - drag.startY);
    const elapsed = Math.max(1, performance.now() - drag.startTime);
    const velocity = dy / elapsed;

    dragRef.current = null;
    setIsDragging(false);

    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (!wasActive) {
      setDragY(0);
      return;
    }

    if (dy > 90 || (dy > 40 && velocity > 0.35)) {
      setDragY(0);
      onClose();
    } else {
      setDragY(0);
    }
  };

  const backdropOpacity = Math.max(0.15, 1 - dragY / 320);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/45 backdrop-blur-[2px] animate-fade-in"
      style={{ opacity: isDragging ? backdropOpacity : undefined }}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className="w-full max-w-lg bg-white rounded-t-3xl shadow-2xl border-t border-slate-100 max-h-[90dvh] flex flex-col animate-slide-up"
        style={{
          transform: dragY > 0 ? `translate3d(0, ${dragY}px, 0)` : undefined,
          transition: isDragging
            ? 'none'
            : 'transform 0.22s cubic-bezier(0.16, 1, 0.3, 1)',
        }}
        onClick={(e) => e.stopPropagation()}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
      >
        {/* Top edge & drag handle zone */}
        <div
          onPointerDown={beginHandleDrag}
          className="flex flex-col items-center pt-2.5 pb-1 shrink-0 touch-none select-none cursor-grab active:cursor-grabbing"
        >
          <div className="w-10 h-1 rounded-full bg-slate-200 mb-2" />
          <div className="w-full px-5 pb-3 flex items-center justify-between border-b border-slate-100">
            <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={onClose}
              className="w-9 h-9 -mr-1.5 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-slate-100 active:bg-slate-200 transition-colors"
              aria-label="Закрыть"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div
          ref={contentRef}
          onPointerDown={beginContentDrag}
          className="px-5 py-4 overflow-y-auto overscroll-contain flex-1"
        >
          {children}
        </div>
      </div>
    </div>
  );
}
