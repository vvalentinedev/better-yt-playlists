// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createShadowHost } from '../../src/ui/mount';
import { detectTheme, luminance, onThemeChange, parseRgb, resetThemeForTests, watchTheme } from '../../src/ui/theme';

const tick = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  resetThemeForTests();
  document.documentElement.removeAttribute('dark');
  document.documentElement.removeAttribute('style');
  document.body.innerHTML = '';
  document.body.removeAttribute('style');
});
afterEach(() => resetThemeForTests());

describe('color parsing', () => {
  it('parses rgb/rgba in comma and space syntax', () => {
    expect(parseRgb('rgb(15, 15, 15)')).toEqual([15, 15, 15, 1]);
    expect(parseRgb('rgba(255, 255, 255, 0.5)')).toEqual([255, 255, 255, 0.5]);
    expect(parseRgb('rgb(0 0 0 / 50%)')).toEqual([0, 0, 0, 0.5]);
    expect(parseRgb('transparent')).toBeNull();
  });

  it('ignores transparent colors and ranks dark below light', () => {
    expect(luminance('rgba(0, 0, 0, 0)')).toBeNull();
    expect(luminance('rgb(15, 15, 15)')!).toBeLessThan(0.05);
    expect(luminance('rgb(255, 255, 255)')!).toBeCloseTo(1);
  });
});

describe('detectTheme', () => {
  it("reads YouTube's dark attribute", () => {
    expect(detectTheme()).toBe('light');
    document.documentElement.setAttribute('dark', '');
    expect(detectTheme()).toBe('dark');
  });

  it('falls back to the page background color', () => {
    document.body.style.backgroundColor = 'rgb(15, 15, 15)';
    expect(detectTheme()).toBe('dark');
    document.body.style.backgroundColor = 'rgb(249, 249, 249)';
    expect(detectTheme()).toBe('light');
  });
});

describe('watchTheme', () => {
  it('tags hosts and follows live theme switches', async () => {
    watchTheme();
    const m = createShadowHost('test');
    document.body.appendChild(m.host);
    expect(m.host.getAttribute('data-theme')).toBe('light');

    const seen: string[] = [];
    onThemeChange((t) => seen.push(t));
    document.documentElement.setAttribute('dark', '');
    await tick();
    expect(m.host.getAttribute('data-theme')).toBe('dark');

    // New hosts start in the current theme.
    const later = createShadowHost('test2');
    expect(later.host.getAttribute('data-theme')).toBe('dark');

    document.documentElement.removeAttribute('dark');
    await tick();
    expect(m.host.getAttribute('data-theme')).toBe('light');
    expect(later.host.getAttribute('data-theme')).toBe('light');
    expect(seen).toEqual(['dark', 'light']);
    m.destroy();
    later.destroy();
  });
});
