import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Info } from 'lucide-react';

interface ToastProps {
  message: string | null;
  tone?: 'info' | 'success';
  onDismiss?: () => void;
}

export function Toast({ message, tone = 'info', onDismiss }: ToastProps) {
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);

  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startTime: number;
  } | null>(null);

  useEffect(() => {
    setOffset({ x: 0, y: 0 });
    setIsDragging(false);
    dragRef.current = null;
  }, [message]);

  if (!message) return null;

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!onDismiss) return;
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startTime: performance.now(),
    };
    setIsDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    const dx = e.clientX - drag.startX;
    const rawDy = e.clientY - drag.startY;
    // Allow free swipe down and sideways, damp upward movement slightly
    const dy = rawDy < 0 ? rawDy * 0.25 : rawDy;

    setOffset({ x: dx, y: dy });
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    const elapsed = Math.max(1, performance.now() - drag.startTime);
    const vx = Math.abs(dx) / elapsed;
    const vy = dy / elapsed;

    dragRef.current = null;
    setIsDragging(false);

    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    const dismissedHorizontally =
      Math.abs(dx) > 56 || (Math.abs(dx) > 24 && vx > 0.35);
    const dismissedDown = dy > 28 || (dy > 14 && vy > 0.25);

    if ((dismissedHorizontally || dismissedDown) && onDismiss) {
      onDismiss();
    } else {
      setOffset({ x: 0, y: 0 });
    }
  };

  const distance = Math.hypot(offset.x, Math.max(0, offset.y));
  const opacity = isDragging ? Math.max(0.25, 1 - distance / 130) : 1;

  return (
    <div className="fixed bottom-24 left-1/2 z-50 -translate-x-1/2 pointer-events-none w-[calc(100%-2rem)] max-w-sm animate-toast-in">
      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        style={{
          transform: `translate3d(${offset.x}px, ${offset.y}px, 0)`,
          opacity,
          transition: isDragging
            ? 'none'
            : 'transform 0.2s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.2s ease',
        }}
        className="pointer-events-auto touch-none select-none cursor-grab active:cursor-grabbing bg-slate-900 text-white px-4 py-3 rounded-2xl shadow-xl flex items-center gap-2.5 text-sm font-medium"
      >
        {tone === 'success' ? (
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
        ) : (
          <Info className="w-4 h-4 text-blue-400 shrink-0" />
        )}
        <span className="leading-snug">{message}</span>
      </div>
    </div>
  );
}
