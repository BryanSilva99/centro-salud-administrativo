type LogoProps = { className?: string; decorative?: boolean };

// Three solid bands share the rounded cross silhouette; no raster asset is used.
export function Logo({ className = '', decorative = false }: LogoProps) {
  return <svg className={`logo ${className}`} viewBox="0 0 120 120" width="120" height="120"
    role={decorative ? undefined : 'img'} aria-label={decorative ? undefined : 'Centro de Salud'}
    aria-hidden={decorative ? true : undefined} focusable="false">
    <path fill="#8fa9ff" d="M56 7H64C72.3 7 79 13.7 79 22V25C79 30 82 35 83.5 41H99C107.3 41 114 47.7 114 56V63C114 71.3 107.3 78 99 78H79V97C79 105.3 72.3 112 64 112H56C47.7 112 41 105.3 41 97V85C41 81 40 78 36 78H21C12.7 78 6 71.3 6 63V56C6 47.7 12.7 41 21 41H39Q41 41 41 39V22C41 13.7 47.7 7 56 7Z" />
    <path fill="#2d3a5e" d="M56 7H64C72.3 7 79 13.7 79 22V29C79 46 73 51 64 54C54 57 46 56 39 64C34 69 32 74 32 78H21C12.7 78 6 71.3 6 63V56C6 47.7 12.7 41 21 41H39Q41 41 41 39V22C41 13.7 47.7 7 56 7Z" />
    <path fill="#d7c6ff" d="M83.5 41C86 58 85 66 72 76Q70 78 72 78H79V97C79 105.3 72.3 112 64 112H56C47.7 112 41 105.3 41 97V85C43 76 51 70 62 66C71 64 79 64 82 55C84 51 84 46 83.5 41Z" />
  </svg>;
}
