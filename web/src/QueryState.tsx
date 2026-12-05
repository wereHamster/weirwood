import * as stylex from "@stylexjs/stylex";
import type { UseQueryResult } from "@tanstack/react-query";
import type * as React from "react";

import { colors } from "./tokens.stylex";
import { useSettledState } from "./useSettledState";

export interface QueryStateProps<T> {
  query: UseQueryResult<T>;
  render: (data: T) => React.ReactNode;
}

export function QueryState<T>(props: QueryStateProps<T>) {
  const { query, render } = props;

  const settledState = useSettledState({ busy: query.isPending, settling: query.isFetching });

  return (
    <div {...settledState}>
      {query.isPending && <p {...stylex.props(styles.message)}>Loading…</p>}
      {query.isError && <p {...stylex.props(styles.message, styles.error)}>{query.error.message}</p>}
      {query.isSuccess && render(query.data)}
    </div>
  );
}

const styles = stylex.create({
  message: {
    color: colors.textMuted,
  },
  error: {
    color: colors.danger,
  },
});
