import { firstName, greetingFor, nextLanguage } from './home';

describe('home model', () => {
  it.each([
    [8, 'morning'],
    [13, 'afternoon'],
    [19, 'evening'],
  ] as const)('greets at %s:00 with %s', (hour, expected) => {
    const d = new Date(2026, 10, 28, hour);
    expect(greetingFor(d)).toBe(expected);
  });

  it('cycles the enabled languages', () => {
    expect(nextLanguage('en')).toBe('hi');
    expect(nextLanguage('hi')).toBe('en');
  });

  it('uses the first name or nothing', () => {
    expect(firstName('  Asha Kumari ')).toBe('Asha');
    expect(firstName('')).toBeNull();
    expect(firstName(null)).toBeNull();
  });
});
