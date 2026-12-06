import { useEffect, useState } from 'react';

type RequestState<T> =
  { data: T; error?: never } | { data?: never; error: Error } | { data?: never; error?: never };

export function useRequest<T>(
  load: ((signal: AbortSignal) => Promise<T>) | undefined,
  revision: number | string = 0,
  successTime?: (data: T) => number,
) {
  const [result, setResult] = useState<{
    load: typeof load;
    revision: typeof revision;
    state: RequestState<T>;
    lastSuccessAt?: number;
  }>();

  useEffect(() => {
    if (!load) return;
    const controller = new AbortController();
    void load(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted)
          setResult({
            load,
            revision,
            state: { data },
            lastSuccessAt: successTime?.(data) ?? Date.now(),
          });
      },
      (error: unknown) => {
        if (!controller.signal.aborted)
          setResult((previous) => ({
            load,
            revision,
            state: { error: error instanceof Error ? error : new Error('Request failed') },
            lastSuccessAt: previous?.lastSuccessAt,
          }));
      },
    );
    return () => controller.abort();
  }, [load, revision, successTime]);

  const state: RequestState<T> =
    result && result.load === load && result.revision === revision ? result.state : {};
  return { ...state, lastSuccessAt: result?.lastSuccessAt };
}
