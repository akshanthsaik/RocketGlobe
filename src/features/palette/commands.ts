import { buildSearchIndex, searchIndex } from "../../domain/search/search";
import { formatWait } from "../../domain/sync/retry";
import { ENTITY_ORDER, moduleFor } from "../../entities/registry";
import { useAppStore } from "../../store";
import type { SyncController } from "../sync/syncContext";

export type CommandSync = Pick<
  SyncController,
  "sync" | "isSyncing" | "isCoolingDown" | "cooldownSeconds"
>;

export interface PaletteCommand {
  id: string;
  label: string;
  /** Extra words that find the command besides its label. */
  keywords: string[];
  /** Why the command can't run right now; null when it can. */
  unavailable?: (sync: CommandSync) => string | null;
  run: (sync: CommandSync) => void;
}

const store = () => useAppStore.getState();

const goToCommands = ENTITY_ORDER.map((kind): PaletteCommand => {
  const { mode, navLabel } = moduleFor(kind);
  return {
    id: `go-${mode}`,
    label: `Go to ${navLabel}`,
    keywords: ["mode", "view", "show"],
    run: () => store().setGlobeMode(mode),
  };
});

export const COMMANDS: readonly PaletteCommand[] = [
  ...goToCommands,
  {
    id: "sync",
    label: "Sync now",
    keywords: ["update", "fetch", "download", "ll2"],
    unavailable: ({ isSyncing, isCoolingDown, cooldownSeconds }) =>
      isSyncing
        ? "A sync is already running"
        : isCoolingDown
          ? `Rate limited, try again in about ${formatWait(cooldownSeconds)}`
          : null,
    run: ({ sync }) => void sync(),
  },
  {
    id: "refresh",
    label: "Refresh data",
    keywords: ["reload"],
    run: () => void store().fetchAllData(),
  },
  {
    id: "timeline",
    label: "Toggle timeline",
    keywords: ["history", "play", "scrub"],
    // The timeline only exists in launches mode.
    run: () => {
      if (store().globeMode !== "launches") store().setGlobeMode("launches");
      store().setTimelineEnabled(!store().timelineEnabled);
    },
  },
];

const commandIndex = buildSearchIndex(
  COMMANDS.map((command) => ({
    key: command.id,
    kind: "command",
    title: command.label,
    terms: command.keywords,
  })),
);
const commandById = new Map(COMMANDS.map((command) => [command.id, command]));

/** Every command for an empty query, else those matching it, best first. */
export function matchCommands(query: string): PaletteCommand[] {
  if (!query.trim()) return [...COMMANDS];
  return searchIndex(commandIndex, query, COMMANDS.length).flatMap((hit) => {
    const command = commandById.get(hit.doc.key);
    return command ? [command] : [];
  });
}
