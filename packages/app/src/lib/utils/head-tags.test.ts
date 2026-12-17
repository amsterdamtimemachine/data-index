import { describe, test, expect } from 'vitest';
import { pageUrl, alternateLocales, alternateLinks } from './head-tags';

describe('head tags', () => {
	test("a page's address in each language: the default carries no param", () => {
		expect(pageUrl('/', 'nl')).toBe('https://data.amsterdamtimemachine.nl/');
		expect(pageUrl('/', 'en')).toBe('https://data.amsterdamtimemachine.nl/?lang=en');
		expect(pageUrl('/about', 'en')).toBe('https://data.amsterdamtimemachine.nl/about?lang=en');
	});

	test('the alternate locale is the other language', () => {
		expect(alternateLocales('nl')).toEqual(['en_GB']);
		expect(alternateLocales('en')).toEqual(['nl_NL']);
	});

	test('a link per language and a default, all to the same page', () => {
		const links = alternateLinks('/about');
		expect(links).toContain(
			'<link rel="alternate" hreflang="nl" href="https://data.amsterdamtimemachine.nl/about" />'
		);
		expect(links).toContain(
			'<link rel="alternate" hreflang="en" href="https://data.amsterdamtimemachine.nl/about?lang=en" />'
		);
		expect(links).toContain(
			'<link rel="alternate" hreflang="x-default" href="https://data.amsterdamtimemachine.nl/about" />'
		);
	});
});
