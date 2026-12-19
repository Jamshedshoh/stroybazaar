import { describe, expect, it } from 'vitest';
import { translator } from '@/i18n';
import { cityLabel, shortId } from './format';

describe('format', () => {
  it('shortens order ids like the website', () => {
    expect(shortId('cmab12k3v9qa')).toBe('K3V9QA');
  });
  it('names cities in the chosen language', () => {
    expect(cityLabel('khujand', 'en')).toBe('Khujand');
    expect(cityLabel('khujand', 'ru')).toBe('Худжанд');
  });
  it('formats money in somoni', () => {
    const text = translator('ru').money(1234.5);
    expect(text).toContain('TJS');
    expect(text.replace(/\D/g, '')).toBe('123450'); // 1 234,50
  });
});
