import { faGear } from "@fortawesome/free-solid-svg-icons";
import { useEffect, useRef, useState } from "preact/hooks";
import { Icon } from "./Icon";

export const woods = [
  { name: "Kaya", texture: new URL("./board3d/kaya.webp", import.meta.url).href, color: "#d6b77d" },
  { name: "Maple", texture: new URL("./board3d/maple.webp", import.meta.url).href, color: "#eed4aa" },
  { name: "Walnut", texture: new URL("./board3d/walnut.webp", import.meta.url).href, color: "#b47b57" },
  { name: "Solid", color: "#d6b77d", texture: undefined },
];

function stored(key: string) {
  try { return JSON.parse(localStorage.getItem(key) ?? "null"); }
  catch { return null; }
}

function usePreference(key: string, initial: number, min: number, max: number) {
  const [value, set] = useState<number>(() => {
    const saved = stored(key);
    return Number.isFinite(saved) && saved >= min && saved <= max ? saved : initial;
  });
  return [value, (next: number) => {
    set(next);
    try { localStorage.setItem(key, JSON.stringify(next)); }
    catch { /* Session only. */ }
  }] as const;
}

function useToggle(key: string) {
  const [enabled, setEnabled] = useState(() => stored(key) === true);
  return [enabled, (next: boolean) => {
    setEnabled(next);
    try { localStorage.setItem(key, JSON.stringify(next)); }
    catch { /* Session only. */ }
  }] as const;
}

const oneSidedHeight = { min: 3.5, max: 7 };
const doubleSidedHeight = { min: 7, max: 14.3 };

export function useAppearance() {
  const [confirmMoves, changeConfirmation] = useToggle("foxwq-web.confirmMoves");
  const [floatingConfirm, changeFloatingConfirm] = useToggle("foxwq-web.floatingConfirm");
  const [mode, setMode] = usePreference("foxwq-web.dimension", 3, 2, 3);
  const [shadow, setShadow] = usePreference("foxwq-web.shadow", 82, 0, 100);
  const [sides, setSides] = usePreference("foxwq-web.stoneSides", 2, 1, 2);
  const single = usePreference("foxwq-web.oneSidedHeight", 5, oneSidedHeight.min, oneSidedHeight.max);
  const double = usePreference("foxwq-web.height", 9.5, doubleSidedHeight.min, doubleSidedHeight.max);
  const [height, setHeight] = sides === 1 ? single : double;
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
  return { confirmMoves, changeConfirmation, floatingConfirm, changeFloatingConfirm, mode, setMode, shadow, setShadow, sides, setSides, height, setHeight, degrees, angle, overhead, setOverhead, wood, material, fuzzy, placement };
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
      <section className="board-option-group" aria-labelledby="board-visual-settings">
        <h3 id="board-visual-settings">Visual settings</h3>
        <div className="board-mode" role="group" aria-label="Board view">
          {[2, 3].map(mode => <button key={mode} type="button" aria-pressed={a.mode === mode}
            onClick={() => a.setMode(mode)}>{mode}D</button>)}
        </div>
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
          {woods.map(({ name, color, texture }, i) => <button key={name} type="button" aria-pressed={a.wood === i}
            onClick={() => a.material(i)}><span style={{ backgroundColor: color, backgroundImage: texture ? `url(${texture})` : "none" }} />{name}</button>)}
        </div>
        <label className="board-switch">Coordinates<input type="checkbox" checked={coordinates}
          onChange={e => onCoordinates(e.currentTarget.checked)} /></label>
        {solid && <>
          <div className="board-mode" role="group" aria-label="Stone shape">
            <button type="button" aria-pressed={a.sides === 1} onClick={() => a.setSides(1)}>One-sided</button>
            <button type="button" aria-pressed={a.sides === 2} onClick={() => a.setSides(2)}>Double-sided</button>
          </div>
          <label for="stone-height">Stone height · {a.height.toFixed(1)} mm</label>
          <input id="stone-height" type="range" {...(a.sides === 1 ? oneSidedHeight : doubleSidedHeight)} step="0.1" value={a.height}
            aria-valuetext={a.height + " mm"} onInput={e => a.setHeight(e.currentTarget.valueAsNumber)} />
        </>}
        <label for="stone-shadow-strength">Stone shadows · {a.shadow}%</label>
        <input id="stone-shadow-strength" type="range" min="0" max="100" value={a.shadow}
          aria-valuetext={a.shadow + "%"} onInput={e => a.setShadow(e.currentTarget.valueAsNumber)} />
        <label className="board-switch">Fuzzy stone placement<input type="checkbox" checked={a.fuzzy}
          onChange={e => a.placement(e.currentTarget.checked)} /></label>
      </section>
      <hr className="board-options-divider" />
      <section className="board-option-group" aria-labelledby="board-playing-settings">
        <h3 id="board-playing-settings">Playing settings</h3>
        <label className="board-switch">Confirm moves<input type="checkbox" checked={a.confirmMoves}
          onChange={e => a.changeConfirmation(e.currentTarget.checked)} /></label>
        {a.confirmMoves && <label className="board-switch">Floating confirm button
          <input type="checkbox" checked={a.floatingConfirm}
            onChange={e => a.changeFloatingConfirm(e.currentTarget.checked)} /></label>}
      </section>
    </section>}
  </div>;
}
