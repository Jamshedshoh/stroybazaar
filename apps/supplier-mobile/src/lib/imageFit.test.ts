import { describe, expect, it } from 'vitest';
import { fitSteps, MAX_UPLOAD_BYTES } from './imageFit';

describe('fitSteps', () => {
  it('needs nothing for a photo already under the limit', () => {
    expect(fitSteps(1200, 900, 1_000_000)).toEqual([]);
  });

  it('shrinks a big camera photo, largest attempt first', () => {
    const steps = fitSteps(4000, 3000, 8_000_000);
    expect(steps.length).toBeGreaterThan(1);
    expect(steps[0]!.width).toBeLessThanOrEqual(2000);
    expect(steps[0]!.quality).toBeLessThanOrEqual(0.8);
    for (let i = 1; i < steps.length; i++) {
      const smaller = steps[i]!.width < steps[i - 1]!.width || steps[i]!.quality < steps[i - 1]!.quality;
      expect(smaller).toBe(true);
    }
  });

  it('never enlarges a photo', () => {
    for (const step of fitSteps(1200, 900, 6_000_000)) expect(step.width).toBeLessThanOrEqual(1200);
    for (const step of fitSteps(900, 1600, 9_000_000)) expect(step.width).toBeLessThanOrEqual(900);
  });

  it('limits uploads to media-api’s 5 MB', () => {
    expect(MAX_UPLOAD_BYTES).toBe(5 * 1024 * 1024);
  });
});
