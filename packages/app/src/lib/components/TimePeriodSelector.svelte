<script lang="ts">
	import type { Histogram, HistogramBin } from '@atm/shared/types';
	import { mergeCss } from '#lib/utils/utils.js';
	import TimePeriodSelectorHistogram from '#lib/components/TimePeriodSelectorHistogram.svelte';
	import TimePeriodSelectorLabels from '#lib/components/TimePeriodSelectorLabels.svelte';
	import TimePeriodSelectorThumb from '#lib/components/TimePeriodSelectorThumb.svelte';
	import TimePeriodSelectorTrack from '#lib/components/TimePeriodSelectorTrack.svelte';
	import Button from '#lib/components/Button.svelte';
	import { asset } from '$app/paths';
	import { translate } from '#lib/utils/translations.js';

	interface Props {
		histogram: Histogram;
		localHistogram?: Histogram | null;
		// the selection's series whether or not it is on screen: the hover names its
		// count under the city-wide bars
		selectionHistogram?: Histogram | null;
		// names the local series ("deze tegel", a place name); shown only while it is on screen
		localLabel?: string;
		// the switch between the city-wide and the selection's series: rendered only
		// when the page hands over a handler (desktop); on/available describe its state
		onToggleLocal?: () => void;
		localToggleOn?: boolean;
		localAvailable?: boolean;
		period?: string;
		onPeriodChange?: (newPeriod: string) => void;
		class?: string;
	}
	let {
		histogram,
		localHistogram = null,
		selectionHistogram = null,
		localLabel = '',
		onToggleLocal = undefined,
		localToggleOn = false,
		localAvailable = false,
		period = undefined,
		onPeriodChange = undefined,
		class: className
	}: Props = $props();

	// Extract time period data
	const timePeriods = $derived(histogram?.bins?.map((bin) => bin.timeSlice.key) || []);
	const displayPeriods = $derived(createDisplayPeriods(histogram?.bins || []));

	// One band. A local series, when the page passes one, replaces the city-wide
	// one; the page decides when that is (see its localHistogram). An empty series
	// still replaces it: that is the band while a selection's data loads.
	const timelineHeight = 15;
	const hideGlobal = $derived(localHistogram !== null);

	// the button shows the series a press leads to, not the one on screen
	const toggleGlyph = $derived.by(() => {
		if (localToggleOn) {
			return asset('glyphs/ToggleGlobalTimeline.svg');
		}
		return asset('glyphs/ToggleLocalTimeline.svg');
	});
	const toggleLabel = $derived.by(() => {
		if (localToggleOn) {
			return translate('toggleGlobalTimeline');
		}
		return translate('toggleLocalTimeline');
	});

	const MIN_BIN_WIDTH = 60;

	// Slider state
	let currentIndex = $state(getInitialIndex());
	let isDragging = $state(false);
	let trackElement: HTMLDivElement | undefined = $state();
	let scrollWrapper: HTMLDivElement | undefined = $state();

	// One-shot: centre the thumb when the period first resolves (it may arrive after
	// mount); a touch on the timeline before that forfeits it. After either, the
	// scroll position is user-owned.
	let hasAutoScrolled = false;

	$effect(() => {
		const wrapper = scrollWrapper;
		const track = trackElement;
		const index = timePeriods.indexOf(period ?? '');
		if (hasAutoScrolled || !wrapper || !track || index < 0) {
			return;
		}
		hasAutoScrolled = true;
		const binWidth = track.scrollWidth / timePeriods.length;
		const thumbCenter = (index + 0.5) * binWidth;
		wrapper.scrollTo({ left: thumbCenter - wrapper.clientWidth / 2 });
	});

	// Update currentIndex when period prop changes
	$effect(() => {
		if (period && timePeriods.length > 0) {
			const index = timePeriods.indexOf(period);
			if (index >= 0 && index !== currentIndex) {
				currentIndex = index;
			}
		}
	});

	function createDisplayPeriods(bins: HistogramBin[]): string[] {
		if (!bins.length) return [];

		const result = bins.map((bin) => {
			return bin.timeSlice.startYear.toString();
		});

		// Add the end year of the last bin for the final tick
		const lastBin = bins[bins.length - 1];
		if (lastBin?.timeSlice?.endYear) {
			result.push(lastBin.timeSlice.endYear.toString());
		}

		return result;
	}

	function getInitialIndex(): number {
		if (!period || !timePeriods.length) return 0;
		const index = timePeriods.indexOf(period);
		if (index >= 0) {
			return index;
		}
		return 0;
	}

	function handleIndexChange(newIndex: number) {
		if (newIndex >= 0 && newIndex < timePeriods.length && onPeriodChange) {
			currentIndex = newIndex;
			const periodValue = timePeriods[newIndex];
			onPeriodChange(periodValue);
		}
	}

	// where the dragging pointer last was, and the frame loop that scrolls the row
	// while it is within EDGE pixels of an edge of the visible window
	const EDGE = 40;
	const EDGE_SPEED = 10;
	let dragX = 0;
	let edgeFrame = 0;

	function handleDragStart(event: PointerEvent) {
		isDragging = true;
		dragX = event.clientX;
		event.preventDefault();
		cancelAnimationFrame(edgeFrame);
		edgeFrame = requestAnimationFrame(scrollAtEdge);
	}

	// the period under the pointer, measured on the track as it is scrolled now
	function selectAt(clientX: number) {
		if (!trackElement) return;
		const rect = trackElement.getBoundingClientRect();
		const percentage = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
		const newIndex = Math.round(percentage * (timePeriods.length - 1));
		if (newIndex !== currentIndex) {
			handleIndexChange(newIndex);
		}
	}

	function handlePointerMove(event: PointerEvent) {
		if (!isDragging) return;
		dragX = event.clientX;
		selectAt(dragX);
	}

	// A drag held near an edge scrolls the row on, so it can reach the periods out of
	// view; a still pointer sends no moves, hence a frame loop.
	function scrollAtEdge() {
		if (!isDragging) {
			edgeFrame = 0;
			return;
		}
		if (scrollWrapper) {
			const rect = scrollWrapper.getBoundingClientRect();
			let speed = 0;
			if (dragX < rect.left + EDGE) {
				speed = -EDGE_SPEED;
			} else if (dragX > rect.right - EDGE) {
				speed = EDGE_SPEED;
			}
			if (speed !== 0) {
				scrollWrapper.scrollLeft += speed;
				selectAt(dragX);
			}
		}
		edgeFrame = requestAnimationFrame(scrollAtEdge);
	}

	function handlePointerUp() {
		isDragging = false;
		cancelAnimationFrame(edgeFrame);
		edgeFrame = 0;
	}

	function handleKeyDown(event: KeyboardEvent) {
		let newIndex = currentIndex;

		switch (event.key) {
			case 'ArrowLeft':
			case 'ArrowDown':
				newIndex = Math.max(0, currentIndex - 1);
				break;
			case 'ArrowRight':
			case 'ArrowUp':
				newIndex = Math.min(timePeriods.length - 1, currentIndex + 1);
				break;
			case 'Home':
				newIndex = 0;
				break;
			case 'End':
				newIndex = timePeriods.length - 1;
				break;
			default:
				return;
		}

		event.preventDefault();
		handleIndexChange(newIndex);
		revealBin(newIndex);
	}

	// A period chosen with the keyboard may lie outside the scrolled view: scroll just
	// enough to show its bin.
	function revealBin(index: number) {
		const wrapper = scrollWrapper;
		const track = trackElement;
		if (!wrapper || !track || timePeriods.length === 0) {
			return;
		}
		const binWidth = track.scrollWidth / timePeriods.length;
		const left = index * binWidth;
		const right = left + binWidth;
		if (left < wrapper.scrollLeft) {
			wrapper.scrollLeft = left;
		} else if (right > wrapper.scrollLeft + wrapper.clientWidth) {
			wrapper.scrollLeft = right - wrapper.clientWidth;
		}
	}
</script>

<!-- Global pointer events for drag behavior: mouse drags reach the document directly;
     touch drags reach it by bubbling from the selected bin, which implicitly captures
     the pointer and, alone among the bins, blocks scrolling via touch-action -->
<svelte:document
	onpointermove={handlePointerMove}
	onpointerup={handlePointerUp}
	onpointercancel={handlePointerUp}
/>

{#if histogram?.bins?.length > 0}
	<div
		role="region"
		aria-label={translate('timelineRegion')}
		class={mergeCss('bg-atm-sand border-t border-atm-sand-border w-full px-4 pt-1', className)}
	>
		<!-- Caption: which series this is; the city-wide default needs none. Kept tight
		     so the bar grows by one small line at most. -->
		{#if hideGlobal && localLabel}
			<div class="text-xs leading-none text-black mb-1 select-none">{localLabel}</div>
		{:else}
			<div class="h-1"></div>
		{/if}
		<div class="flex items-start gap-2">
			<!-- The track scrolls at every width, so the toggle beside it always keeps its
		     place; the hover tooltip is fixed to the screen, so the scrolling never clips
		     it. pointerdown only forfeits the one-shot auto-scroll, it is not an
		     interaction affordance -->
			<!-- svelte-ignore a11y_no_static_element_interactions -->
			<div
				bind:this={scrollWrapper}
				onpointerdown={() => (hasAutoScrolled = true)}
				class="flex-1 min-w-0 overflow-x-auto relative scroll-shadows"
			>
				<!-- each bin at least 60px, so its year fits; narrower than that, the row scrolls -->
				<div
					class="relative"
					style="min-width: {histogram.bins.length *
						MIN_BIN_WIDTH}px; width: 100%; height: {timelineHeight + 25}px;"
					bind:this={trackElement}
				>
					<!-- Histogram Layer: Histogram bars and grid -->
					<TimePeriodSelectorHistogram
						bins={histogram?.bins || []}
						maxCount={histogram?.maxCount || 0}
						localBins={localHistogram?.bins || []}
						localMaxCount={localHistogram?.maxCount || 0}
						{timelineHeight}
						{hideGlobal}
					/>

					<!-- Labels Layer: Year labels -->
					<TimePeriodSelectorLabels {displayPeriods} {timelineHeight} />

					<!-- Interactive Layer: the bins select, drag and show the tooltip -->
					<TimePeriodSelectorTrack
						bins={histogram.bins}
						localBins={localHistogram?.bins || []}
						selectionBins={selectionHistogram?.bins || []}
						{currentIndex}
						onIndexChange={handleIndexChange}
						onDragStart={handleDragStart}
						{timelineHeight}
						onKeyDown={handleKeyDown}
					/>

					<!-- Thumb Layer: the frame around the selected bin, drawing only -->
					<TimePeriodSelectorThumb
						{currentIndex}
						totalBins={histogram.bins.length}
						{timelineHeight}
					/>
				</div>
			</div>
			{#if onToggleLocal}
				<Button
					onclick={onToggleLocal}
					disabled={!localAvailable}
					aria-label={toggleLabel}
					class="p-1 shrink-0"
				>
					<img src={toggleGlyph} alt="" width="24" height="24" />
				</Button>
			{/if}
		</div>
	</div>
{/if}
