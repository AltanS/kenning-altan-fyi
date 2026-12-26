import { ToastSchema, type Toast } from '#app/utils/toast';
import { z } from 'zod';

/**
 * A fetcher payload that really is a toast. Unlike `ToastSchema`, `id` and
 * `type` are required, so a fetcher returning some other object must not be
 * mistaken for a toast just because the schema would default those fields in.
 */
const fetcherToastSchema = ToastSchema.extend({
  id: z.string(),
  type: z.enum(['message', 'success', 'error', 'warning']),
});
import { useEffect, useRef } from 'react';
import { useFetcher } from 'react-router';

import { withToast } from '#app/lib/shell/late-toast';

export function useToast(toast?: Toast | null) {
  const shown = useRef(new Set<string>());

  useEffect(() => {
    if (toast && !shown.current.has(toast.id)) {
      shown.current.add(toast.id);
      withToast((showToast) =>
        showToast[toast.type](toast.title, {
          id: toast.id,
          description: toast.description,
        }),
      );
    }
  }, [toast]);
}

export function useFetcherWithToast<T>() {
  const fetcher = useFetcher<T>();

  useEffect(() => {
    // A fetcher's payload is whatever its action returned, so decode it against
    // the toast contract instead of probing its shape.
    const parsed = fetcherToastSchema.safeParse(fetcher.data);
    if (parsed.success) {
      const { type, title, description, id } = parsed.data;

      withToast((showToast) => showToast[type](title, { id, description }));
    }
  }, [fetcher.data]);

  return fetcher;
}
