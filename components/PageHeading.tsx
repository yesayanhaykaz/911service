'use client';

import { createContext, useContext, type ComponentProps, type ReactNode } from 'react';

const HeadingContext = createContext('');
export function HeadingProvider({ heading, children }: { heading?: string; children: ReactNode }) {
  return <HeadingContext.Provider value={heading || ''}>{children}</HeadingContext.Provider>;
}
export default function PageHeading({ children, ...props }: ComponentProps<'h1'>) {
  const heading = useContext(HeadingContext);
  return <h1 {...props}>{heading || children}</h1>;
}
