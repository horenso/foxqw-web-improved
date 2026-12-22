import { faGear } from "@fortawesome/free-solid-svg-icons";
import { useEffect, useRef, useState } from "preact/hooks";
import { Icon } from "./Icon";

export const woods = [
  { name: "Kaya", color: "#d6b77d" },
  { name: "Maple", color: "#eed4aa" },
  { name: "Walnut", color: "#b47b57" },
];

function stored(key: string) {
  try { return JSON.parse(localStorage.getItem(key) ?? "null"); }
  catch { return null; }
}

export function useAppearance() {
  const [degrees, setDegrees] = useState(() => {
    const tilt = stored("foxwq-web.orbit.v1")?.tilt;
    return Number.isFinite(tilt) ? Math.round(Math.max(0, Math.min(1.12, tilt)) * 180 / Math.PI) : 0;
  });
  const [wood, setWood] = useState<number>(() => {
    const choice = stored("foxwq-web.wood");
    return Number.isInteger(choice) && woods[choice] ? choice : 0;
  });
  const [fuzzy, setFuzzy] = useState(() => {
    try { return localStorage.getItem("foxwq-web.fuzzy") === "on"; }
    catch { return false; }
  });
  function placement(enabled: boolean) {
    setFuzzy(enabled);
    try { localStorage.setItem("foxwq-web.fuzzy", enabled ? "on" : "off"); }
    catch { /* Session only. */ }
  }
  const [overhead, setOverhead] = useState(false);
  function angle(value: number) {
    setOverhead(false);
    setDegrees(value);
    try { localStorage.setItem("foxwq-web.orbit.v1", JSON.stringify({ angle: 0, tilt: value * Math.PI / 180 })); }
    catch { /* Session only. */ }
  }
  function material(value: number) {
    setWood(value);
    try { localStorage.setItem("foxwq-web.wood", JSON.stringify(value)); }
    catch { /* Session only. */ }
  }
  return { degrees, angle, overhead, setOverhead, wood, material, fuzzy, placement };
}

export function BoardSettings({ appearance: a, solid, coordinates, onCoordinates }: {
  appearance: ReturnType<typeof useAppearance>;
  solid: boolean;
  coordinates: boolean;
  onCoordinates: (value: boolean) => void;
}) {
  const [open, show] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const gear = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    function outside(e: Event) {
      if (!root.current?.contains(e.target as Node)) show(false);
    }
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.stopPropagation();
        show(false);
        gear.current?.focus();
      }
    }
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape, true);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape, true);
    };
  }, [open]);
  const value = a.overhead ? 0 : a.degrees;
  return <div ref={root} className="board-settings">
    <button type="button" ref={gear} className="gear" title="Board settings" aria-label="Board settings"
      aria-expanded={open} onClick={() => show(!open)}><Icon icon={faGear} /></button>
    {open && <section className="board-options" aria-label="Board settings">
      <strong>Board settings</strong>
      {solid && <>
        <div className="angle-row">
          <label for="board-angle">Angle · {value}°</label>
          <button type="button" disabled={!a.degrees} onClick={() => a.setOverhead(!a.overhead)}>
            {a.overhead ? "Restore angle" : "Top view"}
          </button>
        </div>
        <input id="board-angle" type="range" min="0" max="64" value={value}
          aria-valuetext={value + " degrees"} onInput={e => a.angle(e.currentTarget.valueAsNumber)} />
      </>}
      <div role="group" aria-label="Wood material" className="wood-options">
        {woods.map(({ name, color }, i) => <button key={name} type="button" aria-pressed={a.wood === i}
          onClick={() => a.material(i)}><span style={{ backgroundColor: color }} />{name}</button>)}
      </div>
      <label className="board-switch">Coordinates<input type="checkbox" checked={coordinates}
        onChange={e => onCoordinates(e.currentTarget.checked)} /></label>
      <label className="board-switch">Fuzzy stone placement<input type="checkbox" checked={a.fuzzy}
        onChange={e => a.placement(e.currentTarget.checked)} /></label>
    </section>}
  </div>;
}
