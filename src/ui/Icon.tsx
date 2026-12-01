/* One name/size/weight API over Phosphor, whichever glyph a name maps to. */
import type { ComponentProps } from "react";
import {
  List,
  X,
  ChartBar,
  Globe,
  SkipBack,
  Play,
  Pause,
  SkipForward,
  ArrowCounterClockwise,
  CaretLeft,
  CaretRight,
  MagnifyingGlass,
} from "@phosphor-icons/react";

type IconName =
  | "menu"
  | "close"
  | "history"
  | "globe"
  | "timeline-prev"
  | "timeline-play"
  | "timeline-pause"
  | "timeline-next"
  | "timeline-reset"
  | "back"
  | "forward"
  | "search";

type PhosphorIcon = typeof List;

const COMPONENTS: Record<IconName, PhosphorIcon> = {
  menu: List,
  close: X,
  history: ChartBar,
  globe: Globe,
  "timeline-prev": SkipBack,
  "timeline-play": Play,
  "timeline-pause": Pause,
  "timeline-next": SkipForward,
  "timeline-reset": ArrowCounterClockwise,
  back: CaretLeft,
  forward: CaretRight,
  search: MagnifyingGlass,
};

interface IconProps extends Omit<ComponentProps<PhosphorIcon>, "weight"> {
  name: IconName;
  size?: number;
  weight?: ComponentProps<PhosphorIcon>["weight"];
}

export function Icon({
  name,
  size = 20,
  weight = "regular",
  ...rest
}: IconProps) {
  const Component = COMPONENTS[name];
  return <Component size={size} weight={weight} {...rest} />;
}
