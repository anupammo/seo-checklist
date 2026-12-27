import type { SEOCheck } from '@/lib/types';
import type { PageContext } from './context';

/** Only images with no alt attribute count as missing: alt="" is the correct way to mark a decorative image (WCAG H67). */
export const missingAlt = (ctx: PageContext) => ctx.images.filter((i) => i.alt === null);
const decorative = (ctx: PageContext) => ctx.images.filter((i) => i.alt === '').length;
export const missingSizes = (ctx: PageContext) => ctx.images.filter((i) => !i.hasSize);

export function altTextCheck(ctx: PageContext): SEOCheck {
  const n = missingAlt(ctx).length;
  const d = decorative(ctx);
  const note = d ? ` (${d} decorative image${d === 1 ? '' : 's'} with alt="" — that's fine)` : '';
  return {
    id: 'images-alt',
    category: 'Images',
    name: 'Image Alt Text',
    status: n === 0 ? 'good' : n <= 2 ? 'warning' : 'error',
    score: n === 0 ? 8 : Math.max(0, 8 - n * 2),
    maxScore: 8,
    message: (n === 0 ? 'Every image has an alt attribute' : `${n} image(s) have no alt attribute`) + note,
    recommendation:
      n > 0
        ? 'Describe each meaningful image in its alt text; give purely decorative images alt=""'
        : 'Good - every image has alt text or is marked decorative',
  };
}

export function imageSizeCheck(ctx: PageContext): SEOCheck {
  const n = missingSizes(ctx).length;
  return {
    id: 'image-sizes',
    category: 'Images',
    name: 'Image Dimensions',
    status: n === 0 ? 'good' : n <= 3 ? 'warning' : 'error',
    score: n === 0 ? 4 : Math.max(0, 4 - Math.floor(n / 2)),
    maxScore: 4,
    message: n === 0 ? 'All images have width/height attributes' : `${n} image(s) missing size attributes`,
    recommendation: n > 0 ? 'Add width and height attributes to all images to prevent layout shifts' : 'Image dimensions are specified',
  };
}

export const imageChecks = [altTextCheck, imageSizeCheck];
