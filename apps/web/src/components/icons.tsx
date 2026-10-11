import type { SVGProps } from "react";

/** Minimal inline icons (no icon pack). Decorative: always paired with a text label. */
function Icon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    />
  );
}

export function CameraIcon() {
  return (
    <Icon>
      <path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h2.2l1.4-2h5.8l1.4 2h2.2A1.5 1.5 0 0 1 20 8.5v9A1.5 1.5 0 0 1 18.5 19h-13A1.5 1.5 0 0 1 4 17.5z" />
      <circle cx="12" cy="13" r="3.5" />
    </Icon>
  );
}

export function PhotosIcon() {
  return (
    <Icon>
      <rect x="3.5" y="5" width="17" height="14" rx="1.5" />
      <path d="m3.5 16 4.6-4.6a1 1 0 0 1 1.4 0L14 16" />
      <path d="m13 15 2.1-2.1a1 1 0 0 1 1.4 0l4 4" />
      <circle cx="15.5" cy="9.5" r="1.4" />
    </Icon>
  );
}

export function CheckIcon() {
  return (
    <Icon strokeWidth={2}>
      <path d="m5 12.5 4.2 4.2L19 7" />
    </Icon>
  );
}

export function RetryIcon() {
  return (
    <Icon strokeWidth={1.8}>
      <path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3" />
      <path d="M4.5 4.5v3.8h3.8" />
    </Icon>
  );
}

export function StarIcon({ filled = false }: { filled?: boolean }) {
  return (
    <Icon strokeWidth={1.7} fill={filled ? "currentColor" : "none"}>
      <path d="m12 3.8 2.5 5.1 5.6.8-4 3.9.9 5.6-5-2.6-5 2.6.9-5.6-4-3.9 5.6-.8z" />
    </Icon>
  );
}

export function DownloadIcon() {
  return (
    <Icon strokeWidth={1.8}>
      <path d="M12 4v11" />
      <path d="m7.5 10.5 4.5 4.5 4.5-4.5" />
      <path d="M5 19.5h14" />
    </Icon>
  );
}

export function CloseIcon() {
  return (
    <Icon strokeWidth={2}>
      <path d="M6 6l12 12M18 6 6 18" />
    </Icon>
  );
}
