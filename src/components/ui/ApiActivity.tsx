'use client';

import { useSyncExternalStore } from 'react';
import { isApiActivityVisible, noApiActivity, subscribeToApiActivity } from '@/lib/api/activity';
import { LoadingNotice } from './LoadingNotice';

export function ApiActivity() {
  const loading = useSyncExternalStore(subscribeToApiActivity, isApiActivityVisible, noApiActivity);
  return loading ? <LoadingNotice label="Cargando información…" variant="floating" /> : null;
}
