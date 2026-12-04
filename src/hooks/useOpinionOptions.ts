'use client';

import { useEffect, useState } from 'react';
import { API } from '@/lib/api/client';
import type { DateRange } from '@/lib/periods';

type OptionResult<T> = { key: string; items: T[]; failed: boolean };

export function useOpinionOptions(ready: boolean, month: string, { date_from, date_to }: DateRange) {
  const [revision, setRevision] = useState(0);
  const [months, setMonths] = useState<OptionResult<{ key: string; label: string }> | null>(null);
  const [posts, setPosts] = useState<OptionResult<{ id: string; title: string }> | null>(null);
  const monthKey = String(revision);
  const postKey = `${month}/${date_from}/${date_to}/${revision}`;

  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    API.conversation.getMonths(controller.signal)
      .then(items => { if (!controller.signal.aborted) setMonths({ key: monthKey, items, failed: false }); })
      .catch(() => { if (!controller.signal.aborted) setMonths({ key: monthKey, items: [], failed: true }); });
    return () => controller.abort();
  }, [ready, monthKey]);

  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    API.conversation.getPostOptions(month, controller.signal, { date_from, date_to })
      .then(items => { if (!controller.signal.aborted) setPosts({ key: postKey, items, failed: false }); })
      .catch(() => { if (!controller.signal.aborted) setPosts({ key: postKey, items: [], failed: true }); });
    return () => controller.abort();
  }, [ready, month, date_from, date_to, postKey]);

  const currentMonths = months?.key === monthKey ? months : null;
  const currentPosts = posts?.key === postKey ? posts : null;
  return {
    months: currentMonths?.items ?? [],
    posts: currentPosts?.items ?? [],
    monthsLoading: !currentMonths,
    postsLoading: !currentPosts,
    failed: Boolean(currentMonths?.failed || currentPosts?.failed),
    retry: () => setRevision(value => value + 1),
  };
}
