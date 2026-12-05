import * as React from "react";

export interface SettledStateOptions {
  busy: boolean;
  settling: boolean;
}

export function useSettledState(options: SettledStateOptions) {
  const { busy, settling } = options;
  const isPending = busy || settling;

  const [isSettled, setIsSettled] = React.useState(false);
  React.useEffect(() => {
    setIsSettled(!isPending);
  }, [isPending]);

  return {
    "aria-busy": busy || undefined,
    "data-unsettled": isSettled && !isPending ? undefined : "",
  } as const;
}
