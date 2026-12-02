import { useEffect, useState, type RefObject } from "react";
import * as Cesium from "cesium";
import { useAppStore } from "../../../store";
import {
  createHoverController,
  installPicking,
  type HoverController,
} from "../interaction/picking";
import { loadCountryLayer, type CountryLayer } from "../layers/countries";
import { addGraticule } from "../layers/graticule";
import { updateMarkerVisibility } from "../layers/markers";
import { createViewer } from "./createViewer";

/** Everything the globe's effects draw into, available once built. */
export interface GlobeLayers {
  viewer: Cesium.Viewer;
  pads: Cesium.CustomDataSource;
  agencies: Cesium.CustomDataSource;
  overlay: Cesium.CustomDataSource;
  /** Null when the outlines failed to load; the rest of the globe still works. */
  countries: CountryLayer | null;
  hover: HoverController;
}

/** Resolves once the container has a real size, which Cesium requires. */
function useHasSize(ref: RefObject<HTMLElement | null>) {
  const [hasSize, setHasSize] = useState(false);

  useEffect(() => {
    const container = ref.current;
    if (!container) return;

    const rect = container.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      setHasSize(true);
      return;
    }

    const observer = new ResizeObserver((entries) => {
      if (
        entries.some((e) => e.contentRect.width > 0 && e.contentRect.height > 0)
      ) {
        observer.disconnect();
        setHasSize(true);
      }
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, [ref]);

  return [hasSize, setHasSize] as const;
}

/**
 * Resolves once every data source has built its geometry. Polled per frame
 * rather than on the clock tick, which stops for good once the viewer is
 * destroyed and would leave this pending.
 */
function whenDataSourcesDrawn(
  viewer: Cesium.Viewer,
  isCancelled: () => boolean,
): Promise<void> {
  return new Promise((resolve) => {
    const check = () => {
      if (isCancelled() || viewer.dataSourceDisplay.ready) resolve();
      else requestAnimationFrame(check);
    };
    check();
  });
}

/**
 * Build the viewer and its layers, and tear them down on unmount. Setup is
 * async, so every await is followed by a cancellation check: StrictMode's
 * double mount makes a torn-down viewer mid-setup routine in dev.
 */
export function useGlobeViewer(
  containerRef: RefObject<HTMLDivElement | null>,
): GlobeLayers | null {
  const [hasSize, setHasSize] = useHasSize(containerRef);
  const [layers, setLayers] = useState<GlobeLayers | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!hasSize || !container) return;

    let cancelled = false;
    const isCancelled = () => cancelled;
    let viewer: Cesium.Viewer | null = null;
    const disposers: (() => void)[] = [];

    const build = async () => {
      try {
        const built = createViewer(container);
        viewer = built;

        const pads = new Cesium.CustomDataSource("pads");
        const agencies = new Cesium.CustomDataSource("agencies");
        const overlay = new Cesium.CustomDataSource("overlay");
        for (const source of [pads, agencies, overlay]) {
          await built.dataSources.add(source);
          if (cancelled) return;
        }

        // The default threshold (half a frame) makes markers crossing the
        // limb pop several frames late; 0.1 looks continuous.
        built.camera.percentageChanged = 0.1;
        disposers.push(
          built.camera.changed.addEventListener(() =>
            updateMarkerVisibility(built, [pads, agencies]),
          ),
        );

        // Its own try: losing the outlines must not take the globe down.
        let countries: CountryLayer | null = null;
        try {
          countries = await loadCountryLayer(built, isCancelled);
        } catch (error) {
          console.error("Failed to load country outlines", error);
        }
        if (cancelled) return;

        const hover = createHoverController(built, { pads, agencies });
        disposers.push(
          installPicking(built, hover, {
            onPad: (id) => {
              const state = useAppStore.getState();
              if (state.globeMode === "launches") state.showPadLaunches(id);
              else state.focus("pad", id);
            },
            onAgency: (id) => useAppStore.getState().focus("agency", id),
          }),
        );

        setLayers({ viewer: built, pads, agencies, overlay, countries, hover });

        // The land fill is what hides the grid on land. Geometry builds in the
        // background, so a grid added earlier draws over the continents until
        // the fill catches up.
        await whenDataSourcesDrawn(built, isCancelled);
        if (cancelled) return;
        const disposeGraticule = await addGraticule(built);
        if (cancelled) {
          disposeGraticule();
          return;
        }
        disposers.push(disposeGraticule);
      } catch (error) {
        if (!cancelled) {
          console.error("Failed to initialize Cesium viewer", error);
          setHasSize(false);
        }
      }
    };

    build();

    return () => {
      cancelled = true;
      disposers.forEach((dispose) => dispose());
      if (viewer && !viewer.isDestroyed()) viewer.destroy();
      setLayers(null);
    };
  }, [hasSize, containerRef, setHasSize]);

  return layers;
}
