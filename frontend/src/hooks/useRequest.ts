import { useEffect, useState } from 'react';

type RequestState<T> =
  { data: T; error?: never } | { data?: never; error: true } | { data?: never; error?: never };

export function useRequest<T>(load: (signal: AbortSignal) => Promise<T>, revision = 0) {
  const [result, setResult] = useState<{
    load: typeof load;
    revision: number;
    state: RequestState<T>;
  }>();

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setResult({ load, revision, state: { data } });
      },
      () => {
        if (!controller.signal.aborted) setResult({ load, revision, state: { error: true } });
      },
    );
    return () => controller.abort();
  }, [load, revision]);

  return result?.load === load && result.revision === revision ? result.state : {};
}
