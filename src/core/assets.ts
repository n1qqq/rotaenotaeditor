import type { Note } from './chart';
export const noteColours = ['#75e5ff', '#ac9dff', '#ffdb83', '#ed80c0', '#88e49a'];
const files = import.meta.glob('../../res/**/*.png', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;
export const asset = (name: string) => files[`../../res/${name}.png`];
export function noteAsset(n: Pick<Note, 'kind'> & { size?: string; direction?: string }): string {
  const names = {
    tap: 'Tap',
    flick: 'Flick',
    catch: 'Catch',
    slide: n.size === 'large' ? 'Slide_Large' : 'Slide_Small',
    rotate: n.direction === 'ccw' ? 'Rotate_Blue' : 'Rotate_Red',
  };
  return asset('notes/' + names[n.kind]);
}
export interface Sprite {
  image: HTMLImageElement;
  x: number;
  y: number;
  w: number;
  h: number;
}
const cache = new Map<string, Sprite>();
export function sprite(url: string): Sprite | undefined {
  if (cache.has(url)) return cache.get(url);
  const image = new Image();
  const item = { image, x: 0, y: 0, w: 0, h: 0 };
  cache.set(url, item);
  image.onload = () => {
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(image, 0, 0);
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let x0 = image.width,
      y0 = image.height,
      x1 = 0,
      y1 = 0;
    for (let y = 0; y < image.height; y++)
      for (let x = 0; x < image.width; x++)
        if (data[(y * image.width + x) * 4 + 3] > 10) {
          x0 = Math.min(x0, x);
          y0 = Math.min(y0, y);
          x1 = Math.max(x1, x);
          y1 = Math.max(y1, y);
        }
    Object.assign(item, { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 });
  };
  image.src = url;
  return item;
}
export function drawSymbol(
  ctx: CanvasRenderingContext2D,
  n: Note,
  x: number,
  y: number,
  width: number,
  alpha = 1,
) {
  const s = sprite(noteAsset(n));
  if (!s?.w) return;
  const scale = width / s.h;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.PI / 2);
  ctx.globalAlpha *= alpha;
  ctx.drawImage(
    s.image,
    s.x,
    s.y,
    s.w,
    s.h,
    (-s.w * scale) / 2,
    (-s.h * scale) / 2,
    s.w * scale,
    s.h * scale,
  );
  ctx.restore();
}

// Five-track editor only: one source-pixel scale preserves the original artwork sizes.
// Minimap and toolbar icons deliberately retain their existing sizing.
export function mappingSymbolWidth(n: Note, tapWidth: number) {
  if (n.kind === 'rotate') return tapWidth * 1.5;
  const reference = sprite(asset('notes/Tap')),
    s = sprite(noteAsset(n));
  return reference?.h && s?.h ? (tapWidth * s.h) / reference.h : 0;
}
