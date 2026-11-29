import type { KeyboardEvent, ReactNode } from "react";

interface PressableProps {
  className: string;
  onPress: () => void;
  label: string;
  children: ReactNode;
}

/**
 * A clickable block that is not a <button>, so it can hold block content.
 * Carries the button role and Enter/Space activation a real button would.
 */
export function Pressable({
  className,
  onPress,
  label,
  children,
}: PressableProps) {
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onPress();
    }
  };

  return (
    <div
      className={className}
      role="button"
      tabIndex={0}
      onClick={onPress}
      onKeyDown={onKeyDown}
      aria-label={label}
    >
      {children}
    </div>
  );
}
