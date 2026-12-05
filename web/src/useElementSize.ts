import * as React from "react";

export interface ElementSize {
  width: number;
  height: number;
}

export function useElementSize<T extends HTMLElement>() {
  const [element, setElement] = React.useState<T | null>(null);
  const [size, setSize] = React.useState<ElementSize | undefined>(undefined);

  React.useLayoutEffect(() => {
    if (!element) {
      return;
    }
    const { width, height } = element.getBoundingClientRect();
    setSize({ width, height });

    const observer = new ResizeObserver(([entry]) => {
      if (entry) {
        setSize({ width: entry.contentRect.width, height: entry.contentRect.height });
      }
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);

  return [setElement, size] as const;
}
