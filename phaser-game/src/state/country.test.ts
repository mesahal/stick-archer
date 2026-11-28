import { describe, expect, it } from 'vitest';
import { COUNTRY_CODES, countriesByName, countryName, flagEmoji, guessCountry } from './country';

describe('country', () => {
  it('has every code once', () => {
    expect(COUNTRY_CODES.length).toBe(249);
    expect(new Set(COUNTRY_CODES).size).toBe(COUNTRY_CODES.length);
  });
  it('builds flag emoji from the code', () => {
    expect(flagEmoji('BD')).toBe('🇧🇩');
    expect(flagEmoji('bd')).toBe('');
    expect(flagEmoji('')).toBe('');
  });
  it('guesses from the browser languages', () => {
    expect(guessCountry(['en-BD', 'en'])).toBe('BD');
    expect(guessCountry(['en', 'zh-Hant-TW'])).toBe('TW');
    expect(guessCountry(['en', 'fr'])).toBe('');
    expect(guessCountry(['en-XX'])).toBe('');
  });
  it('names and sorts countries', () => {
    expect(countryName('BD')).toBe('Bangladesh');
    const list = countriesByName();
    expect(list[0].name.localeCompare(list[1].name)).toBeLessThanOrEqual(0);
  });
});
