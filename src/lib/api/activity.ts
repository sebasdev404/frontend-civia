const listeners = new Set<() => void>();
let pending = 0;
let visible = false;
let delay: ReturnType<typeof setTimeout> | undefined;

export function subscribeToApiActivity(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export const isApiActivityVisible = () => visible;
export const noApiActivity = () => false;

function showActivity(next: boolean) {
  if (next === visible) return;
  visible = next;
  listeners.forEach(listener => listener());
}

export async function trackApiRequest<T>(request: () => Promise<T>, background = false): Promise<T> {
  if (background || typeof window === 'undefined') return request();

  if (pending++ === 0) delay = setTimeout(() => showActivity(true), 160);
  try {
    return await request();
  } finally {
    if (--pending === 0) {
      clearTimeout(delay);
      showActivity(false);
    }
  }
}
