import { describe, expect, it } from 'vitest';
import { serializeJsonLd } from './json-ld';

describe('serializeJsonLd', () => {
  it('cannot close the script element it is embedded in', () => {
    const out = serializeJsonLd({ name: '</script><script>alert(1)</script>' });
    expect(out).not.toContain('</script');
    expect(out).not.toContain('<');
    expect(out).not.toContain('>');
  });

  it('escapes ampersands and the JavaScript line terminators', () => {
    const out = serializeJsonLd({ name: 'A & B\u2028C\u2029D' });
    expect(out).not.toContain('&');
    expect(out).not.toMatch(/[\u2028\u2029]/);
  });

  it('round-trips to the original data', () => {
    const data = { '@type': 'Question', name: 'Is <title> & "EMD" safe?\u2028', nested: { list: [1, 'two'] } };
    expect(JSON.parse(serializeJsonLd(data))).toEqual(data);
  });
});
