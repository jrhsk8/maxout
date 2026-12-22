/** Keeps the page and the address bar in step. */

import { useEffect, useRef, useState } from 'react';

import { pathToRoute, placeRoute, type Route, routeToPath } from './route.js';

/** Asks before leaving a match. */
export interface LeaveGuard {
  message: string;
  onLeave: () => void;
}

export interface Router {
  route: Route;
  navigate: (route: Route, opts?: { replace?: boolean }) => void;
  setLeaveGuard: (guard: LeaveGuard | null) => void;
}

function currentPath(): string {
  return typeof window !== 'undefined' ? window.location.pathname : '/';
}

function currentSearch(): string {
  return typeof window !== 'undefined' ? window.location.search : '';
}

function currentFullPath(): string {
  return currentPath() + currentSearch();
}

function writePath(path: string, replace: boolean): void {
  if (typeof window === 'undefined') return;
  const url = path + window.location.hash;
  if (replace) window.history.replaceState(null, '', url);
  else window.history.pushState(null, '', url);
}

export function useRoute(): Router {
  const [route, setRoute] = useState<Route>(() => pathToRoute(currentPath(), currentSearch()));
  // In a ref, so the listener below always sees the newest one.
  const guardRef = useRef<LeaveGuard | null>(null);
  const routeRef = useRef(route);
  routeRef.current = route;

  // /history turns into /history/solo, without adding a step to the back button.
  useEffect(() => {
    const canonical = routeToPath(route);
    if (route.kind === 'place' && currentFullPath() !== canonical) writePath(canonical, true);
    if (typeof window === 'undefined') return;
    const onPop = () => {
      const guard = guardRef.current;
      if (guard) {
        if (!window.confirm(guard.message)) {
          // They stayed, so put the address back.
          writePath(routeToPath(routeRef.current), false);
          return;
        }
        guardRef.current = null;
        guard.onLeave();
      }
      setRoute(pathToRoute(window.location.pathname, window.location.search));
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
    // Mount-only: the popstate listener must not churn per navigation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const navigate = (next: Route, opts?: { replace?: boolean }) => {
    const path = routeToPath(next);
    if (path !== currentFullPath()) {
      const guard = guardRef.current;
      if (guard) {
        if (typeof window !== 'undefined' && !window.confirm(guard.message)) return;
        guardRef.current = null;
        guard.onLeave();
      }
      writePath(path, Boolean(opts?.replace));
    }
    setRoute(next);
  };

  const setLeaveGuard = (guard: LeaveGuard | null) => {
    guardRef.current = guard;
  };

  return { route, navigate, setLeaveGuard };
}

export { placeRoute };
