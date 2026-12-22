export type Renderer = {
  HEAP8: Int8Array;
  _initialize(): number;
  _render(...args: number[]): void;
};
export default function create(options: {
  canvas: HTMLCanvasElement;
  coordinates: boolean;
  locateFile: () => string;
}): Promise<Renderer>;
