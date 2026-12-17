<script lang="ts">
	import { mergeCss } from '#lib/utils/utils.js';

	interface Props {
		href?: string; // For svelte-markdown compatibility (image src)
		src?: string; // Standard img src prop
		// the short caption under the image: markdown's quoted title, ![…](src "caption")
		title?: string;
		text?: string; // For svelte-markdown compatibility (alt text)
		// what the image shows, for those who cannot see it: markdown's ![alt](src)
		alt?: string;
		class?: string;
		loading?: 'lazy' | 'eager';
		// in running text: the image alone, one line of text high, no figure or caption
		inline?: boolean;
	}

	let {
		href,
		src,
		title,
		text,
		alt,
		class: className,
		loading = 'lazy',
		inline = false
	}: Props = $props();

	// Use href from svelte-markdown if available, otherwise use src
	const imageSrc = $derived(href ?? src ?? '');
	// Use text from svelte-markdown if available, otherwise use alt
	const imageAlt = $derived(text ?? alt ?? '');

	const baseClasses = 'h-auto shadow-[0_0_20px_0_rgba(0,0,0,0.15)]';
	const inlineClasses = 'inline-block align-middle h-8 w-auto mx-1';
	const figureClasses = 'mb-6 flex flex-col items-center';
	const captionClasses = 'text-base text-gray-600 mt-2 text-center italic';
</script>

{#if inline}
	<img
		src={imageSrc}
		alt={imageAlt}
		{loading}
		class={mergeCss(`${baseClasses} ${inlineClasses}`, className)}
	/>
{:else}
	<figure class={mergeCss(figureClasses, className)}>
		<img src={imageSrc} alt={imageAlt} {loading} class={baseClasses} />
		{#if title}
			<figcaption class={captionClasses}>
				{title}
			</figcaption>
		{/if}
	</figure>
{/if}
