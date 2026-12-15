import {
  MAX_DECISION_IMAGE_BYTES,
  MAX_DECISION_IMAGES,
  MAX_DECISION_IMAGES_TOTAL_BYTES,
  acceptDecisionImages,
  decisionImageRefusal,
} from './decision-images';

const png = (size = 1000) => ({ type: 'image/png', size });

describe('decisionImageRefusal', () => {
  it('takes the four raster formats up to 5 MiB', () => {
    for (const type of ['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
      expect(decisionImageRefusal({ type, size: 10 })).toBeNull();
    expect(decisionImageRefusal(png(MAX_DECISION_IMAGE_BYTES))).toBeNull();
  });

  it('refuses SVG, an empty file and one over 5 MiB', () => {
    expect(decisionImageRefusal({ type: 'image/svg+xml', size: 10 })).toMatch(
      /PNG, JPEG, WebP and GIF/
    );
    expect(decisionImageRefusal(png(0))).toBe('The image is empty.');
    expect(decisionImageRefusal(png(MAX_DECISION_IMAGE_BYTES + 1))).toBe(
      'The image is larger than 5 MiB.'
    );
  });
});

describe('acceptDecisionImages', () => {
  it('takes the files that fit and says why the first other one did not', () => {
    const files = [png(), { type: 'text/plain', size: 3 }, png()];
    const { images, refusal } = acceptDecisionImages(files, {
      count: 0,
      bytes: 0,
    });
    expect(images).toEqual([files[0], files[2]]);
    expect(refusal).toMatch(/Only PNG/);
  });

  it('stops at the most screenshots', () => {
    const { images, refusal } = acceptDecisionImages([png()], {
      count: MAX_DECISION_IMAGES,
      bytes: 0,
    });
    expect(images).toEqual([]);
    expect(refusal).toBe('A send-back takes at most 10 screenshots.');
  });

  it('stops at the most bytes in all', () => {
    const { images, refusal } = acceptDecisionImages([png(2000)], {
      count: 1,
      bytes: MAX_DECISION_IMAGES_TOTAL_BYTES - 1000,
    });
    expect(images).toEqual([]);
    expect(refusal).toBe('The screenshots may add up to 6 MB.');
  });
});
