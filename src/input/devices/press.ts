// iOS WebKit only applies :active to touched buttons once a touchstart listener exists, so the
// press-and-spring button feedback (GDD §10.1, UI-25) needs one. It is a no-op: it reads nothing,
// and all input still flows through intents (ADR 0008).
export interface ListenerTarget {
  addEventListener(type: string, fn: () => void, opts: { passive: boolean }): void;
}

const noop = (): void => undefined;

export function enableActiveStates(doc: ListenerTarget): void {
  doc.addEventListener('touchstart', noop, { passive: true });
}
