// Original decorative SVGs. The adjacent visible label names each control.
const paths = {
  home: 'm3 10 9-7 9 7M5 9v12h5v-7h4v7h5V9',
  wallet: 'M3 5h16v4M3 5v15h18V9H3m14 4v3h4',
  calendar: 'M4 5h16v16H4ZM8 3v4m8-4v4M4 11h16m-12 4h2m4 0h2',
  users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-3.9M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm8-7a4 4 0 0 1 0 8',
  patient: 'M15 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m6.5-10a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM19 9v6m-3-3h6',
  search: 'm21 21-5-5m2-6a7 7 0 1 0-14 0 7 7 0 0 0 14 0Z',
  service: 'M9 3h6v6h6v6h-6v6H9v-6H3V9h6Z',
  room: 'M4 21V3h13v18M2 21h20M8 7h5m-5 4h5m0 5h1',
  professional: 'M5 3v5a5 5 0 0 0 10 0V3M3 3h4m6 0h4m-7 10v3a5 5 0 0 0 10 0v-2m0-6a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z',
  clock: 'M12 7v5l3 2m6-2a9 9 0 1 0-18 0 9 9 0 0 0 18 0Z',
  logout: 'M9 4H4v16h5m5-12 4 4-4 4m-6-4h13',
} as const;

export type IconName = keyof typeof paths;

export function Icon({ name }: { name: IconName }) {
  return <svg className="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d={paths[name]} /></svg>;
}
