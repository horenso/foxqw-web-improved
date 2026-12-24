import { useEffect, useRef, useState } from "preact/hooks";

const positionKey = "foxwq-web.confirmPosition";
const buttonSize = 72;
const margin = 12;
const dragThreshold = 6;
const clamp = (value: number) => Math.min(1, Math.max(0, value));

function savedPosition() {
  try {
    const position = JSON.parse(localStorage.getItem(positionKey) ?? "null");
    if (Number.isFinite(position?.x) && Number.isFinite(position?.y)) {
      return { x: clamp(position.x), y: clamp(position.y) };
    }
  } catch { /* Use the default position. */ }
  return { x: .94, y: .86 };
}

export function FloatingConfirm({ coordinate, onConfirm }: {
  coordinate: string | null;
  onConfirm: () => void;
}) {
  const [position, setPosition] = useState(savedPosition);
  const viewport = useRef<HTMLDivElement>(null);
  const drag = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    position: typeof position;
    moved: boolean;
  } | undefined>(undefined);
  const suppressClick = useRef(false);

  function move(pointerId: number, x: number, y: number) {
    const gesture = drag.current;
    const bounds = viewport.current?.getBoundingClientRect();
    if (!gesture || gesture.pointerId !== pointerId || !bounds) return;
    const dx = x - gesture.startX;
    const dy = y - gesture.startY;
    if (!gesture.moved && Math.hypot(dx, dy) < dragThreshold) return;
    gesture.moved = true;
    suppressClick.current = true;
    const horizontalRange = Math.max(1, bounds.width - buttonSize - 2 * margin);
    const verticalRange = Math.max(1, bounds.height - buttonSize - 2 * margin);
    const next = {
      x: clamp(gesture.position.x + dx / horizontalRange),
      y: clamp(gesture.position.y + dy / verticalRange),
    };
    setPosition(next);
    return next;
  }

  // Follow the pointer even if the browser transfers capture while the button moves.
  useEffect(() => {
    function onMove(event: PointerEvent) {
      move(event.pointerId, event.clientX, event.clientY);
    }
    function onUp(event: PointerEvent) {
      if (drag.current?.pointerId !== event.pointerId) return;
      const next = move(event.pointerId, event.clientX, event.clientY);
      drag.current = undefined;
      if (next) {
        try { localStorage.setItem(positionKey, JSON.stringify(next)); }
        catch { /* The button keeps its position until dismissed. */ }
      }
    }
    function onCancel(event: PointerEvent) {
      if (drag.current?.pointerId !== event.pointerId) return;
      setPosition(drag.current.position);
      drag.current = undefined;
    }
    window.addEventListener("pointermove", onMove, true);
    window.addEventListener("pointerup", onUp, true);
    window.addEventListener("pointercancel", onCancel, true);
    return () => {
      window.removeEventListener("pointermove", onMove, true);
      window.removeEventListener("pointerup", onUp, true);
      window.removeEventListener("pointercancel", onCancel, true);
    };
  }, []);

  const inset = buttonSize + 2 * margin;
  const inactive = coordinate === null;
  return <div ref={viewport} className="floating-confirm-viewport">
    <div className="move-confirmation floating-confirm" role={inactive ? undefined : "group"}
      aria-label={inactive ? undefined : "Selected move"} style={{
      left: `calc(${position.x * 100}% + ${margin - inset * position.x}px)`,
      top: `calc(${position.y * 100}% + ${margin - inset * position.y}px)`,
      width: buttonSize,
      height: buttonSize,
    }}>
      <button type="button" className="button" aria-label="Confirm"
        aria-disabled={inactive}
        tabIndex={inactive ? -1 : undefined}
        title={inactive ? "Drag to reposition." : "Confirm move. Drag to reposition."}
        onContextMenu={event => event.preventDefault()}
        onDragStart={event => event.preventDefault()}
        onPointerDown={event => {
          if (drag.current || !event.isPrimary || event.button !== 0) return;
          suppressClick.current = false;
          drag.current = {
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            position,
            moved: false,
          };
          event.currentTarget.setPointerCapture?.(event.pointerId);
        }}
        onClick={event => {
          if (!inactive && (!suppressClick.current || event.detail === 0)) onConfirm();
          suppressClick.current = false;
        }}>
        Confirm{!inactive && <small>{coordinate}</small>}
      </button>
    </div>
  </div>;
}
