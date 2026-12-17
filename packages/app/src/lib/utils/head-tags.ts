/**
 * The language metadata in the page's head: the page's address in its own language
 * for link previews, the locales, and the same page in every language for search
 * engines. Addresses are on the public site and leave out the map's state (the tile,
 * the period, the filters): they name the page, not a view of it.
 */
import { DEFAULT_LANGUAGE, LANGUAGES, LANGUAGE_PARAM, type Language } from './translations';

export const SITE_URL = 'https://data.amsterdamtimemachine.nl';

export const LOCALES: Record<Language, string> = { nl: 'nl_NL', en: 'en_GB' };

/** The page in a language on the public site; the default language carries no param. */
export function pageUrl(pathname: string, language: Language): string {
	const url = new URL(pathname, SITE_URL);
	if (language !== DEFAULT_LANGUAGE) {
		url.searchParams.set(LANGUAGE_PARAM, language);
	}
	return url.href;
}

/** The locales of the other languages, for og:locale:alternate. */
export function alternateLocales(language: Language): string[] {
	return LANGUAGES.filter((l) => l !== language).map((l) => LOCALES[l]);
}

/** A link per language to the same page, and the default language for everyone else. */
export function alternateLinks(pathname: string): string {
	const links = LANGUAGES.map(
		(l) => `<link rel="alternate" hreflang="${l}" href="${escapeAttr(pageUrl(pathname, l))}" />`
	);
	links.push(
		`<link rel="alternate" hreflang="x-default" href="${escapeAttr(pageUrl(pathname, DEFAULT_LANGUAGE))}" />`
	);
	return links.join('\n\t\t');
}

function escapeAttr(value: string): string {
	return value.replaceAll('&', '&amp;').replaceAll('"', '&quot;');
}
