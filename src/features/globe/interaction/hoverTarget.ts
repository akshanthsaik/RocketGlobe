/**
 * What a picked object on the globe is. Shared by `Globe.tsx`'s hover and click
 * handlers so both agree on what counts as a target. Cesium-free, so it is unit
 * tested with plain fixtures.
 */
export interface HoverTarget {
  kind: "pad" | "agency";
  id: number;
  name: string;
}

/**
 * Cesium's `PropertyBag` exposes each entry as a `Property`, so raw values are
 * reachable only through `getValue()`. Duck-typed so this module does not
 * import Cesium.
 */
interface PropertyLike {
  getValue?: (time?: unknown) => unknown;
}

function readProperty(properties: unknown, key: string): unknown {
  if (!properties || typeof properties !== "object") return undefined;

  const property = (properties as Record<string, unknown>)[key];
  if (!property || typeof property !== "object") return undefined;

  const getValue = (property as PropertyLike).getValue;
  if (typeof getValue !== "function") return undefined;

  return getValue.call(property);
}

/**
 * A `scene.pick` / `scene.pickAsync` result is `{ primitive, id }` where `id` is
 * the Entity. Country polygons, the globe surface and empty space are not
 * targets.
 */
export function hoverTargetFromPick(picked: unknown): HoverTarget | null {
  if (!picked || typeof picked !== "object") return null;

  const entity = (picked as { id?: unknown }).id;
  if (!entity || typeof entity !== "object") return null;

  const properties = (entity as { properties?: unknown }).properties;
  const kind = readProperty(properties, "type");
  if (kind !== "pad" && kind !== "agency") return null;

  // Markers carry `padId`/`padName` or `agencyId`/`agencyName`.
  const id = readProperty(properties, `${kind}Id`);
  if (typeof id !== "number") return null;
  const name = readProperty(properties, `${kind}Name`);
  return { kind, id, name: typeof name === "string" ? name : "" };
}

/**
 * Hover fires on every pointer move; this is what keeps a restyle and a render
 * request from happening per mouse pixel.
 */
export function hoverTargetsEqual(
  a: HoverTarget | null,
  b: HoverTarget | null,
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return a.kind === b.kind && a.id === b.id;
}

/** The globe entity id a target corresponds to, matching `syncPads`/`syncAgencies`. */
export function entityIdForHoverTarget(target: HoverTarget): string {
  return `${target.kind}-${target.id}`;
}
