/** Keeps the latest value where a callback can read it without being rebuilt. */

import { type RefObject, useEffect, useRef } from 'react';

export function useLatestRef<T>(value: T): RefObject<T> {
  const ref = useRef(value);
  useEffect(() => {
    ref.current = value;
  }, [value]);
  return ref;
}
