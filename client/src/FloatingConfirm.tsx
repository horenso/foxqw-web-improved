import { useRef, useState } from "preact/hooks";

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
  return { x: 1, y: 1 };
}

export function FloatingConfirm({ coordinate, onConfirm }: {
  coordinate: string;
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

  return <div ref={viewport} className="floating-confirm-viewport">
    <div className="move-confirmation floating-confirm" role="group" aria-label="Selected move" style={{
      left: `calc(${margin}px + (100% - ${buttonSize + 2 * margin}px) * ${position.x})`,
      top: `calc(${margin}px + (100% - ${buttonSize + 2 * margin}px) * ${position.y})`,
      width: buttonSize,
      height: buttonSize,
    }}>
      <button type="button" className="button" aria-label="Confirm"
        title="Confirm move. Drag to reposition."
        onPointerDown={event => {
          if (!event.isPrimary || event.button !== 0) return;
          suppressClick.current = false;
          drag.current = {
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            position,
            moved: false,
          };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={event => move(event.pointerId, event.clientX, event.clientY)}
        onPointerUp={event => {
          if (drag.current?.pointerId !== event.pointerId) return;
          const next = move(event.pointerId, event.clientX, event.clientY);
          drag.current = undefined;
          if (next) {
            try { localStorage.setItem(positionKey, JSON.stringify(next)); }
            catch { /* Session only. */ }
          }
        }}
        onLostPointerCapture={event => {
          if (drag.current?.pointerId === event.pointerId) {
            setPosition(drag.current.position);
            drag.current = undefined;
          }
        }}
        onClick={event => {
          if (!suppressClick.current || event.detail === 0) onConfirm();
          suppressClick.current = false;
        }}>
        Confirm<small>{coordinate}</small>
      </button>
    </div>
  </div>;
}
