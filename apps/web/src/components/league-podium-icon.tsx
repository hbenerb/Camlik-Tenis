export function LeaguePodiumIcon({ accent, className }: { accent: string; className?: string }) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 64 64" className={className} fill="none">
      <ellipse cx="32" cy="59" rx="28" ry="3" fill="#17211c" opacity="0.16" />
      <rect x="4" y="32" width="20" height="25" rx="4" fill="#ffefd4" />
      <rect x="41" y="39" width="19" height="18" rx="4" fill="#ffdcad" />
      <rect x="22" y="25" width="20" height="32" rx="4" fill="#fffdf5" />
      <rect x="4" y="54" width="56" height="4" rx="2" fill="#ffefd4" />
      <path d="M29.9 31h3.9v14.2h-3.5v-9.8l-2.4 1.5v-3.5l2-1.4Z" fill={accent} />
      <path d="M9.7 40.4c0-2.4 1.7-4 4.3-4s4.2 1.5 4.2 3.7c0 1.6-.8 2.7-2.4 4l-2.3 1.8h4.8v2.8H9.7v-2.5l4.2-3.6c.8-.7 1.2-1.3 1.2-2 0-.8-.5-1.2-1.2-1.2-.8 0-1.3.5-1.3 1.4l-2.9-.4Z" fill={accent} />
      <path d="M46 42h7.5v2.4l-2.4 2c1.8.3 2.8 1.4 2.8 3 0 2.2-1.7 3.6-4.2 3.6-2.7 0-4.3-1.4-4.3-3.7h2.9c0 .9.5 1.3 1.4 1.3.8 0 1.3-.4 1.3-1.1 0-.8-.5-1.1-1.4-1.1h-1.4v-2.1l2.4-2h-4.6V42Z" fill={accent} />
      <path d="M32 3.5c.7 0 1.2.4 1.5 1l2.3 4.8 5.3.8c1.5.2 2.1 2 .9 3l-3.8 3.7.9 5.2c.3 1.5-1.3 2.7-2.6 2L32 21.5 27.3 24c-1.3.7-2.9-.5-2.6-2l.9-5.2-3.8-3.7c-1.2-1-.6-2.8.9-3l5.3-.8 2.3-4.8c.3-.6.8-1 1.7-1Z" fill="#ffc74a" />
      <path d="m29.2 9.5 1.3-2.7c.3-.7 1.3-.3 1 .4l-1.4 3c-.2.4-.5.6-.9.6l-3 .5c-.7.1-.9-.9-.2-1l3.2-.8Z" fill="#fff3be" />
      <path d="m11 15 1.4-3.4L14 15l3.4 1.5-3.4 1.4-1.6 3.5-1.4-3.5-3.5-1.4L11 15Zm40.5 10.4 1-2.5 1.1 2.5 2.5 1.1-2.5 1-1.1 2.5-1-2.5-2.5-1 2.5-1.1Z" fill="#fff3d7" />
    </svg>
  );
}
