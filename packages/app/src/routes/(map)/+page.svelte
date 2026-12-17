<!-- (map)/+page.svelte -->
<script lang="ts">
	import { translate } from '#lib/utils/translations.js';
	import { resolve } from '$app/paths';
	import { filterParams, emptyCategories } from '#lib/utils/filters.js';
	import { formatPlaceTitle } from '#lib/utils/format.js';
	import { tick, untrack, onMount } from 'svelte';
	import { afterNavigate } from '$app/navigation';
	import { navigateParams } from '#lib/utils/navigate.js';
	import { mapSelection } from '#lib/state/map-selection.svelte.js';
	import { createTimelineScope } from '#lib/state/timeline-scope.svelte.js';
	import { createMapData } from '#lib/state/map-data.svelte.js';
	import { createMapPadding } from '#lib/state/map-padding.svelte.js';
	import { createSearchPause } from '#lib/state/search-pause.svelte.js';
	import { isValidCellId } from '#lib/utils/utils.js';
	import { notifyOnce, notifyFailure, linkMessage } from '#lib/state/notify.js';
	import { createMediaQuery, MOBILE_QUERY, MOBILE_MAX_WIDTH } from '#lib/utils/media.svelte.js';
	import FeaturesPanelResizeHandle, {
		panelWidthCss,
		type PanelCols
	} from '#lib/components/FeaturesPanelResizeHandle.svelte';
	import type { UiSortMode } from '#lib/utils/sort-modes.js';
	import Heatmap from '#lib/components/Heatmap.svelte';
	import TimePeriodSelector from '#lib/components/TimePeriodSelector.svelte';
	import FilterPanel from '#lib/components/FilterPanel.svelte';
	import FeaturesPanel from '#lib/components/FeaturesPanel.svelte';
	import { announcer } from '#lib/a11y/announcer.svelte.js';
	import { mapSentence } from '#lib/a11y/announcements.js';
	import NavContainer from '#lib/components/NavContainer.svelte';
	import FiltersStatusPanel from '#lib/components/FiltersStatusPanel.svelte';
	import Nav from '#lib/components/Nav.svelte';
	import NavItem from '#lib/components/NavItem.svelte';
	import LanguageSwitch from '#lib/components/LanguageSwitch.svelte';
	import type { PageData } from './$types';
	import type { HeatmapTimeline } from '@atm/shared/types';
	import type { PanelSubject } from '#lib/state/panel-features.svelte.js';
	import { createFeatureLink } from '#lib/state/feature-link.svelte.js';
	import { PUBLIC_DEFAULT_CENTER } from '$app/env/public';
	import { createEmptyHeatmap, getCellIdFromLonLat } from '#lib/utils/heatmap.js';

	let { data }: { data: PageData } = $props();

	const isMobile = createMediaQuery(MOBILE_QUERY);

	const filters = $derived(data.filters);
	// a paused search term stays in the chip but leaves every fetch
	const search = createSearchPause(() => filters);
	const searchPaused = $derived(search.paused);
	const activeFilters = $derived(search.activeFilters);
	const activeParams = $derived(filterParams(activeFilters, data.metadata));
	// a category with nothing selected: nothing is fetched, the panels say so
	const emptyFilters = $derived(emptyCategories(activeFilters, data.metadata));
	const idle = $derived(emptyFilters.length > 0);

	// the collapsed filters line, in one piece
	const filtersStatus = $derived({
		filters: activeFilters,
		metadata: data.metadata,
		place: data.selectedPlace
	});

	// The city-wide heatmap and histogram, refetched when the filters change; the
	// first heatmap runs the one-time setup below.
	const mapData = createMapData(
		{
			get params() {
				return idle ? null : activeParams;
			}
		},
		initializeFromHeatmap,
		// with the panel open its list speaks for the results; closed, the map's total does
		(histogram) => {
			if (!showPanel) {
				announcer.announce(mapSentence(histogram.totalFeatures));
			}
		}
	);
	const heatmapTimeline = $derived(mapData.timeline);
	const dimensions = $derived(mapData.dimensions);
	$effect(() => {
		mapSelection.setDimensions(dimensions ?? null);
	});
	const histogram = $derived(mapData.histogram);

	// Page-owned so the chosen size survives the panel's open/close cycles.
	let panelCols = $state<PanelCols>(3);

	// Cell-view sorting; the URL seeds the initial value, this state owns it after.
	let sortMode = $state<UiSortMode>(untrack(() => data?.currentSort) ?? 'sample');
	let sampleSeed = $state<string | undefined>(untrack(() => data?.currentSampleSeed));

	// The URL carries only what affects the current view: the seed param exists
	// only while the sample sort is active (the in-memory seed survives, so
	// returning to sample restores the same shuffle and re-writes the param).
	function handleSortChange(mode: UiSortMode) {
		sortMode = mode;
		if (mode === 'sample') {
			mapSelection.updateUrlParam('sort', null);
			if (sampleSeed) {
				mapSelection.updateUrlParam('sampleSeed', sampleSeed);
			}
		} else {
			mapSelection.updateUrlParam('sort', mode);
			mapSelection.updateUrlParam('sampleSeed', null);
		}
	}

	function handleShuffle() {
		const seed = Math.random().toString(36).slice(2, 10);
		sampleSeed = seed;
		mapSelection.updateUrlParam('sampleSeed', seed);
	}

	const panelWidth = $derived.by(() => {
		if (isMobile.matches) {
			return undefined;
		}
		return panelWidthCss(panelCols);
	});

	const gridColumns = $derived.by(() => {
		if (isMobile.matches) {
			return undefined;
		}
		return panelCols;
	});

	let currentPeriod = $derived(mapSelection.currentPeriod);
	let selectedCellId = $derived(mapSelection.selectedCellId);
	let selectedCellBounds = $derived(mapSelection.selectedCellBounds);
	let showCellModal = $derived(mapSelection.showCellModal);

	// Navigation state
	let navExpanded = $state(true);

	// the map's camera keeps the strip between the nav and the panel in view
	let navElement = $state<HTMLDivElement>();
	let panelElement = $state<HTMLDivElement>();
	const mapPadding = createMapPadding({
		get navElement() {
			return navElement;
		},
		get panelElement() {
			return panelElement;
		},
		get navExpanded() {
			return navExpanded;
		},
		get panelOpen() {
			return showPanel;
		},
		get isMobile() {
			return isMobile.matches;
		}
	});

	let currentHeatmap = $derived(
		heatmapTimeline?.[currentPeriod] ?? (dimensions ? createEmptyHeatmap() : null)
	);

	function getLastAvailablePeriod(timeline: HeatmapTimeline | null): string {
		if (!timeline) return '';
		const periods = Object.keys(timeline);
		return periods.length > 0 ? periods[periods.length - 1] : '';
	}

	// One-time setup, run when the heatmap first arrives (not onMount — the data is now
	// fetched client-side and isn't ready at mount). The guard keeps it to the first load;
	// later filter-change fetches just refresh the data through the reactive state above.
	let hasInitialized = false;
	function initializeFromHeatmap() {
		if (hasInitialized || !dimensions || !heatmapTimeline) return;
		hasInitialized = true;
		mapSelection.setDimensions(dimensions);

		// Period: the URL param if it names a loaded slice, else the most recent one.
		// Slice keys derive from the bin configuration, so bookmarked URLs can go stale.
		// The period is the one wrong value that gets corrected: the page needs a slice.
		let initialPeriod = getLastAvailablePeriod(heatmapTimeline);
		let replacedPeriod: string | null = null;
		if (data.periodParam) {
			if (heatmapTimeline[data.periodParam]) {
				initialPeriod = data.periodParam;
			} else {
				replacedPeriod = data.periodParam;
			}
		}
		mapSelection.initialize(initialPeriod);

		tick().then(() => {
			const unknownValues = [...data.unknownValues];
			if (replacedPeriod) {
				mapSelection.updateUrlParam('period', initialPeriod);
			}

			// the deep-linked cell, checked against the now-available grid; a wrong one is ignored
			if (data.cellParam && dimensions && !placePanelOpen) {
				if (isValidCellId(data.cellParam, dimensions)) {
					mapSelection.selectCell(data.cellParam);
				} else {
					unknownValues.push(data.cellParam);
				}
			}

			// everything wrong with the link, in one toast on arrival
			const linkNotice = linkMessage(unknownValues, replacedPeriod);
			if (linkNotice) {
				notifyOnce(linkNotice);
			}

			// Set URL defaults if no parameters exist
			const hasUrlParams = window.location.search.length > 0;
			if (!hasUrlParams && heatmapTimeline) {
				const lastPeriod = getLastAvailablePeriod(heatmapTimeline);
				if (lastPeriod) {
					mapSelection.syncUrlParameters(lastPeriod);

					// Skip the default cell on mobile — the map opens unfiltered there.
					if (window.innerWidth > MOBILE_MAX_WIDTH && PUBLIC_DEFAULT_CENTER && dimensions) {
						const [lon, lat] = PUBLIC_DEFAULT_CENTER.split(',').map(Number);
						if (Number.isFinite(lon) && Number.isFinite(lat)) {
							mapSelection.selectCell(getCellIdFromLonLat(lon, lat, dimensions));
						}
					}
				}
			}
		});
	}

	// The timeline's scope: the whole city, or the panel subject. It fetches the
	// subject's series itself from what the page describes here.
	const timelineScope = createTimelineScope({
		get isMobile() {
			return isMobile.matches;
		},
		get cellModalOpen() {
			return showCellModal;
		},
		get placePanelOpen() {
			return placePanelOpen;
		},
		get placeTitle() {
			if (data.selectedPlace) {
				return formatPlaceTitle(data.selectedPlace);
			}
			return null;
		},
		get cellBounds() {
			return selectedCellBounds;
		},
		get placeId() {
			if (placePanelOpen && data.selectedPlace) {
				return data.selectedPlace.placeId;
			}
			return null;
		},
		get params() {
			return idle ? null : activeParams.toString();
		}
	});

	// The loaders' failures, which they cannot show themselves. The metadata loads once
	// per visit; the place is looked up again on every navigation, so it reports each time.
	// A shallow navigation only rewrites the URL and loads nothing.
	onMount(() => {
		if (data.metadataFailure) {
			notifyFailure('indexNotLoaded', data.metadataFailure);
		}
	});
	afterNavigate(({ shallow }) => {
		if (shallow) {
			return;
		}
		if (data.placeRestoreFailure) {
			notifyFailure('placeFilterNotRestored', data.placeRestoreFailure);
		}
	});

	function handlePeriodChange(period: string) {
		mapSelection.updatePeriod(period);
		mapSelection.updateUrlParam('period', period);
	}

	// Handle cell selection from map; selecting a cell takes over the panel from
	// the place view, but never clears the place filter itself.
	function handleCellClick(cellId: string | null) {
		mapSelection.selectCell(cellId);
		if (cellId && placePanelOpen) {
			setPlacePanel(false);
		}
	}

	function handleFeaturesPanelClose() {
		if (placePanelOpen) {
			setPlacePanel(false);
			return;
		}
		mapSelection.selectCell(null);
	}

	// Place panel: the features panel showing a searched place's cell set. The URL
	// flag is its only state, read by the loader; a search pick, the chip and the
	// panel's close all navigate to set or clear it, like any other filter change.
	const placePanelOpen = $derived(data.placePanelOpen ?? false);

	function setPlacePanel(open: boolean) {
		navigateParams((p) => {
			if (open) {
				p.set('placePanel', '1');
			} else {
				p.delete('placePanel');
			}
		});
	}

	function handleTogglePlacePanel() {
		setPlacePanel(!placePanelOpen);
	}

	// an open place panel takes the panel from the cell
	$effect(() => {
		if (placePanelOpen) {
			untrack(() => mapSelection.selectCell(null));
		}
	});

	const panelSubject = $derived.by(() => {
		if (placePanelOpen && data.selectedPlace) {
			return { kind: 'place', place: data.selectedPlace } as PanelSubject;
		}
		if (selectedCellId) {
			return {
				kind: 'cell',
				cellId: selectedCellId,
				bounds: selectedCellBounds ?? undefined
			} as PanelSubject;
		}
		return null;
	});
	const showPanel = $derived.by(() => {
		if (!panelSubject) {
			return false;
		}
		if (panelSubject.kind === 'place') {
			return true;
		}
		return showCellModal;
	});

	// the filter counts are taken within the period and, while the timeline shows the
	// subject's series, within that subject: the open place, else the selected cell
	const countsScope = $derived.by(() => {
		const params = new URLSearchParams();
		if (currentPeriod) {
			params.set('timeSlice', currentPeriod);
		}
		if (timelineScope.showsLocal) {
			if (placePanelOpen && data.selectedPlace) {
				params.set('placeId', data.selectedPlace.placeId);
			} else if (selectedCellBounds) {
				params.set('minLon', String(selectedCellBounds.minLon));
				params.set('maxLon', String(selectedCellBounds.maxLon));
				params.set('minLat', String(selectedCellBounds.minLat));
				params.set('maxLat', String(selectedCellBounds.maxLat));
			}
		}
		return params.toString();
	});

	// the expanded card in the URL: written while one is open, restored from a link
	createFeatureLink({
		get searchQuery() {
			return activeFilters.searchQuery;
		},
		writeParams: mapSelection.updateUrlParams
	});

	// what the timeline shows, for the empty panel's hint: the selection's series,
	// else the city-wide one where the switch exists to leave it
	const timelineView = $derived.by(() => {
		if (timelineScope.histogram !== null) {
			return 'local' as const;
		}
		if (timelineScope.onToggle !== undefined) {
			return 'cityWide' as const;
		}
		return undefined;
	});

	// The period active when the panel's subject was picked — the mobile minimap
	// shows the map as it was at that moment, so it must not track later drags.
	let panelSelectionPeriod = $state('');
	$effect(() => {
		const subject = panelSubject;
		if (!subject) {
			return;
		}
		untrack(() => {
			panelSelectionPeriod = mapSelection.currentPeriod;
		});
	});
</script>

<!-- Preloaded from the SSR head: the map data downloads alongside the app bundle
     instead of after hydration. crossorigin matches fetch()'s cors/same-origin mode. -->
<svelte:head>
	{#if mapData.heatmapUrl && mapData.histogramUrl}
		<link rel="preload" as="fetch" href={mapData.heatmapUrl} crossorigin="anonymous" />
		<link rel="preload" as="fetch" href={mapData.histogramUrl} crossorigin="anonymous" />
	{/if}
</svelte:head>

<!-- inline 100dvh tracks the mobile browser chrome; browsers without dvh drop the
     declaration and fall back to the h-screen class -->
<!-- Two rows: the map, then the timeline. The features panel sits in the map's row but
     comes after the timeline in the markup, so keyboard and screen reader order is
     filters, timeline, results, while the screen shows the timeline at the bottom. -->
<div
	class="relative grid grid-rows-[minmax(0,1fr)_auto] grid-cols-[minmax(0,1fr)] w-screen h-screen"
	style:height="100dvh"
>
	<h1 class="sr-only">{translate('siteTitle')}</h1>
	<div class="relative row-start-1 col-start-1">
		{#if currentHeatmap && dimensions}
			<Heatmap
				heatmap={currentHeatmap}
				{dimensions}
				{selectedCellId}
				placeCells={data.selectedPlace?.cells}
				hoverCells={mapSelection.hoveredCells ?? undefined}
				placeSelected={placePanelOpen}
				padding={mapPadding.padding}
				{handleCellClick}
			/>
		{/if}

		<NavContainer
			bind:isExpanded={navExpanded}
			bind:element={navElement}
			class="absolute top-0 left-0 z-30"
		>
			{#snippet header()}
				<Nav class="p-3">
					<NavItem href={resolve('/about')} label={translate('navAbout')} />
					<LanguageSwitch />
				</Nav>
			{/snippet}
			<FilterPanel
				metadata={data.metadata}
				{filters}
				activeParams={activeParams.toString()}
				selectedPlace={data.selectedPlace}
				onTogglePlacePanel={handleTogglePlacePanel}
				{placePanelOpen}
				{searchPaused}
				onToggleSearch={search.toggle}
				{idle}
				{countsScope}
			/>
		</NavContainer>

		<!-- Show filters status when nav is collapsed -->
		{#if !navExpanded}
			<FiltersStatusPanel
				status={filtersStatus}
				class="absolute top-3 left-3 max-w-[calc(100%-1.5rem)]"
			/>
		{/if}
	</div>

	{#if histogram}
		<TimePeriodSelector
			period={currentPeriod}
			{histogram}
			localHistogram={timelineScope.histogram}
			selectionHistogram={timelineScope.subjectSeries}
			localLabel={timelineScope.label}
			onToggleLocal={timelineScope.onToggle}
			localToggleOn={timelineScope.switchOn}
			localAvailable={timelineScope.available}
			onPeriodChange={handlePeriodChange}
			class="row-start-2 col-start-1 z-40 bg-atm-sand border-t border-atm-sand-border"
		/>
	{/if}

	{#if showPanel && panelSubject}
		<div class="relative z-30 row-start-1 col-start-1 pointer-events-none">
			<div
				bind:this={panelElement}
				role="region"
				aria-label={translate('results')}
				class="pointer-events-auto absolute top-0 right-0 w-full h-full bg-atm-sand overflow-hidden border-l border-solid border-atm-sand-border shadow-[-5px_0px_20px_5px_rgba(0,0,0,0.07)]"
				style:width={panelWidth}
			>
				<FeaturesPanelResizeHandle cols={panelCols} onSizeChange={(cols) => (panelCols = cols)} />
				<div class="h-full overflow-y-auto">
					<FeaturesPanel
						subject={panelSubject}
						placeCells={data.selectedPlace?.cells}
						period={currentPeriod}
						timeline={heatmapTimeline ?? undefined}
						dimensions={dimensions ?? undefined}
						selectionPeriod={panelSelectionPeriod}
						filters={activeFilters}
						emptyCategories={emptyFilters}
						{gridColumns}
						{sortMode}
						{sampleSeed}
						onSortChange={handleSortChange}
						onShuffle={handleShuffle}
						onClose={handleFeaturesPanelClose}
						{timelineView}
					/>
				</div>
			</div>
		</div>
	{/if}
</div>
