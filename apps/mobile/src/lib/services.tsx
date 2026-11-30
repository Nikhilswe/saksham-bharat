import { createContext, useContext, type ReactNode } from 'react';

import type { Services } from '@domain';

const ServicesContext = createContext<Services | null>(null);

/** Provides the DI container built in `app/di` (ADR 0004). */
export function ServicesProvider({
  services,
  children,
}: {
  services: Services;
  children: ReactNode;
}) {
  return <ServicesContext.Provider value={services}>{children}</ServicesContext.Provider>;
}

/** Port implementations for features. Tests pass fakes through `ServicesProvider`. */
export function useServices(): Services {
  const services = useContext(ServicesContext);
  if (!services) throw new Error('useServices must be used inside <ServicesProvider>');
  return services;
}
