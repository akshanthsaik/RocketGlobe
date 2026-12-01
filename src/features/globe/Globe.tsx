import { useEffect, useMemo, useRef } from "react";
import {
  getActiveLaunches,
  getActiveLaunchesChronological,
} from "../../domain/launches/filters";
import { getLaunchYearHistogram } from "../../domain/launches/history";
import { useEntityLaunchCounts } from "../../hooks/useEntityLaunchCounts";
import { useAppStore } from "../../store";
import { useLaunchQuery } from "../../store/selectors";
import { useCameraController } from "./camera/useCameraController";
import { shadeCountries } from "./layers/countries";
import {
  syncAgencies,
  syncPads,
  updateMarkerVisibility,
} from "./layers/markers";
import { updateOverlay } from "./layers/overlay";
import { computeAgencyPositions, selectPadsForGlobe } from "./markerData";
import { Attribution } from "./overlays/Attribution";
import { GlobeControls } from "./overlays/GlobeControls";
import { GlobeStats } from "./overlays/GlobeStats";
import { Legend } from "./overlays/Legend";
import { NextLaunch } from "./overlays/NextLaunch";
import { PadFocusCard } from "./overlays/PadFocusCard";
import { PadInsetView } from "./overlays/PadInsetView";
import { useGlobeViewer } from "./viewer/useGlobeViewer";
import "./Globe.css";

export function Globe() {
  const containerRef = useRef<HTMLDivElement>(null);
  const layers = useGlobeViewer(containerRef);

  const pads = useAppStore((s) => s.pads);
  const launches = useAppStore((s) => s.launches);
  const agencies = useAppStore((s) => s.agencies);
  const padById = useAppStore((s) => s.padById);
  const agencyById = useAppStore((s) => s.agencyById);
  const selectedLaunch = useAppStore((s) => s.selection.launch);
  const selectedPad = useAppStore((s) => s.selection.pad);
  const selectedRocket = useAppStore((s) => s.selection.rocket);
  const selectedAgency = useAppStore((s) => s.selection.agency);
  const globeMode = useAppStore((s) => s.globeMode);
  const isLoading = useAppStore((s) => s.isLoading);
  const padSearchQuery = useAppStore((s) => s.entitySearch.pad);

  // The same query the sidebar list uses, so list and markers always agree.
  const query = useLaunchQuery();
  const { timelineEnabled, timelineDate } = query;
  const activeLaunches = useMemo(() => getActiveLaunches(query), [query]);
  const chronological = useMemo(
    () => getActiveLaunchesChronological(query),
    [query],
  );

  const launchesForPads =
    globeMode !== "launches"
      ? launches
      : timelineEnabled
        ? chronological
        : activeLaunches;
  const padCounts = useEntityLaunchCounts(launchesForPads, "pad_id");

  const agencyPositions = useMemo(
    () => computeAgencyPositions(agencies, padById, launches),
    [agencies, padById, launches],
  );

  const padsToShow = useMemo(
    () =>
      selectPadsForGlobe({
        mode: globeMode,
        pads,
        launches,
        activeLaunches,
        padSearchQuery,
        timelineEnabled,
        selectedRocket,
        selectedAgency,
      }),
    [
      globeMode,
      pads,
      launches,
      activeLaunches,
      padSearchQuery,
      timelineEnabled,
      selectedRocket,
      selectedAgency,
    ],
  );

  const cameraInput = useMemo(
    () => ({
      globeMode,
      selectedLaunch,
      selectedPad,
      selectedRocket,
      timelineEnabled,
      timelineLaunches: chronological,
      launches,
      padById,
      agencyById,
    }),
    [
      globeMode,
      selectedLaunch,
      selectedPad,
      selectedRocket,
      timelineEnabled,
      chronological,
      launches,
      padById,
      agencyById,
    ],
  );
  const { focusCard, flownPadId, resetView } = useCameraController(
    layers,
    cameraInput,
  );

  useEffect(() => {
    if (!layers?.countries) return;
    shadeCountries(
      layers.countries,
      globeMode === "agencies" ? agencies : null,
    );
    layers.viewer.scene.requestRender();
  }, [layers, globeMode, agencies]);

  useEffect(() => {
    if (!layers || isLoading) return;
    const { viewer, pads: padSource, agencies: agencySource, hover } = layers;
    const hoveredId = hover.hoveredEntityId();

    if (globeMode === "agencies") {
      if (padSource.entities.values.length > 0) padSource.entities.removeAll();
      syncAgencies(agencySource, agencyPositions, hoveredId);
    } else {
      if (agencySource.entities.values.length > 0) {
        agencySource.entities.removeAll();
      }
      syncPads(padSource, padsToShow, padCounts, hoveredId);
    }

    // A hovered marker can be filtered out from under the pointer.
    if (
      hoveredId &&
      !padSource.entities.getById(hoveredId) &&
      !agencySource.entities.getById(hoveredId)
    ) {
      hover.drop();
    }

    updateMarkerVisibility(viewer, [padSource, agencySource]);
    viewer.scene.requestRender();
  }, [layers, isLoading, globeMode, padsToShow, padCounts, agencyPositions]);

  useEffect(() => {
    if (!layers) return;

    // undefined leaves a highlight in place; null removes it.
    const selectedLaunchPad = selectedLaunch?.pad_id
      ? padById.get(selectedLaunch.pad_id)
      : null;

    const followsTimeline =
      globeMode === "launches" &&
      timelineEnabled &&
      timelineDate &&
      chronological.length > 0;
    const current = chronological[chronological.length - 1];
    const timelinePad = followsTimeline
      ? current?.pad_id
        ? padById.get(current.pad_id)
        : undefined
      : null;

    updateOverlay(layers.overlay, selectedLaunchPad, timelinePad);
    layers.viewer.scene.requestRender();
  }, [
    layers,
    selectedLaunch,
    padById,
    globeMode,
    timelineEnabled,
    timelineDate,
    chronological,
  ]);

  // The inset describes the selection's pad, else the pad last flown to.
  const insetPad = selectedLaunch?.pad_id
    ? padById.get(selectedLaunch.pad_id)
    : (selectedPad ??
      (flownPadId === null ? null : padById.get(flownPadId)) ??
      null);
  const showInset = Boolean(
    (selectedLaunch || selectedPad || flownPadId !== null) &&
    !isLoading &&
    !focusCard,
  );

  const insetHistory = useMemo(
    () =>
      insetPad
        ? getLaunchYearHistogram(
            launches.filter((launch) => launch.pad_id === insetPad.id),
          )
        : [],
    [launches, insetPad],
  );

  return (
    <div className="globe-container">
      <div ref={containerRef} className="cesium-viewer" />
      <div className="globe-overlays">
        <div className="globe-corner-top-left">
          <NextLaunch />
          <GlobeStats />
        </div>
        <GlobeControls onResetView={resetView} />
        <Legend mode={globeMode} />

        <div className="globe-corner-bottom-right">
          {/* Shown during a flight, in the slot the inset takes on arrival. */}
          {focusCard && (
            <PadFocusCard
              padName={focusCard.padName}
              agencyName={focusCard.agencyName}
            />
          )}
          {showInset && (
            <PadInsetView
              pad={insetPad}
              launch={selectedLaunch}
              history={insetHistory}
            />
          )}
          <Attribution />
        </div>
      </div>

      {!layers && (
        <div className="globe-loading-overlay" role="status">
          <div className="loading-bar" />
          <div className="loading-text">Starting the globe…</div>
        </div>
      )}
    </div>
  );
}
