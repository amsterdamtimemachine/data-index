/**
 * The page's language, per request: `lang` in the URL decides, and every translate()
 * during that request's render reads it. The html shell declares it, and carries the
 * description, the page's address and locales, and the page in every language for
 * search engines and link previews.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import type { Handle } from '@sveltejs/kit/hooks';
import {
	DEFAULT_LANGUAGE,
	LANGUAGE_PARAM,
	parseLanguage,
	setLanguageSource,
	translate,
	type Language
} from '#lib/utils/translations.js';
import { LOCALES, pageUrl, alternateLocales, alternateLinks } from '#lib/utils/head-tags.js';

const requestLanguage = new AsyncLocalStorage<Language>();
setLanguageSource(() => requestLanguage.getStore() ?? DEFAULT_LANGUAGE);

export const handle: Handle = ({ event, resolve }) => {
	const language = parseLanguage(event.url.searchParams.get(LANGUAGE_PARAM));
	return requestLanguage.run(language, () => {
		const description = translate('metaDescription');
		const pathname = event.url.pathname;
		return resolve(event, {
			transformPageChunk: ({ html }) =>
				html
					.replace('%lang%', language)
					.replace('%locale%', LOCALES[language])
					.replace('%localeAlternate%', alternateLocales(language).join(','))
					.replaceAll('%pageUrl%', pageUrl(pathname, language))
					.replace('%alternates%', alternateLinks(pathname))
					.replaceAll('%description%', description)
		});
	});
};
