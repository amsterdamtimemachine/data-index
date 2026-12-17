<script lang="ts">
	import { resolve, asset } from '$app/paths';
	import { mergeCss } from '#lib/utils/utils.js';
	import { translate, withLanguage } from '#lib/utils/translations.js';
	import type { Snippet } from 'svelte';

	interface Props {
		class?: string;
		children?: Snippet;
	}

	let { class: className, children }: Props = $props();
</script>

<nav
	aria-label={translate('siteNavigation')}
	class={mergeCss(
		'w-full bg-atm-sand flex items-center justify-between h-[50px] border-b border-atm-sand-border',
		className
	)}
>
	<a href={withLanguage(resolve('/(map)'))} class="no-underline flex items-center">
		<img src={asset('logos/atm_logo_big.png')} alt={translate('logoAlt')} class="h-[34px]" />
	</a>
	<div class="flex items-center gap-2">
		{@render children?.()}
	</div>
</nav>
