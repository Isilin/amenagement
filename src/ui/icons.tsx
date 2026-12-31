import type { ReactNode } from 'react';

/** Icons on a 24 grid, one stroke. */
const icon = (children: ReactNode) => {
  const Icon = () => (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
  return Icon;
};

export const BackIcon = icon(<path d="M15 5l-7 7 7 7" />);
export const UndoIcon = icon(<path d="M8 5L4 9l4 4M4 9h10a5 5 0 010 10h-4" />);
export const RedoIcon = icon(<path d="M16 5l4 4-4 4M20 9H10a5 5 0 000 10h4" />);
export const PlusIcon = icon(<path d="M12 5v14M5 12h14" />);
export const MinusIcon = icon(<path d="M5 12h14" />);
export const FitIcon = icon(
  <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />,
);
export const TrashIcon = icon(
  <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5" />,
);
export const CopyIcon = icon(<path d="M9 9h11v11H9zM15 9V4H4v11h5" />);
export const MoreIcon = icon(
  <path d="M5 12h.01M12 12h.01M19 12h.01" strokeWidth="3" />,
);
export const SelectIcon = icon(<path d="M6 4l12 8-5.5 1.2L9.5 19z" />);
export const RoomIcon = icon(<path d="M4 5h16v14H4z" />);
export const OutlineIcon = icon(
  <path d="M4 5h9v5h7v9H8l-4-4zM4 5h.01M13 5h.01M20 10h.01M20 19h.01" />,
);
export const DoorIcon = icon(
  <path d="M3 20h5M20 20h1M8 20V6a14 14 0 0112 14" />,
);
export const WindowIcon = icon(<path d="M3 9v6M21 9v6M3 10h18M3 14h18" />);
export const FrenchIcon = icon(
  <path d="M3 17h2M19 17h2M5 17V9a8 8 0 017 8 8 8 0 017-8v8" />,
);
export const PassageIcon = icon(
  <path d="M3 9v6h3V9zM18 9v6h3V9zM9 12h.01M12 12h.01M15 12h.01" />,
);
export const LayersIcon = icon(<path d="M12 4l9 5-9 5-9-5zM3 14l9 5 9-5" />);
export const TurnLeftIcon = icon(<path d="M4 5v5h5M4.5 10a8 8 0 112 7.5" />);
export const TurnRightIcon = icon(
  <path d="M20 5v5h-5M19.5 10a8 8 0 10-2 7.5" />,
);
export const DownloadIcon = icon(<path d="M12 4v11M7 11l5 5 5-5M4 20h16" />);
export const UploadIcon = icon(<path d="M12 16V5M7 9l5-5 5 5M4 20h16" />);
export const SplitIcon = icon(<path d="M3 12h6M15 12h6M12 5v14" />);
export const LinkIcon = icon(
  <path d="M10 14a4 4 0 005.7 0l3-3A4 4 0 0013 5.300l-1 1M14 10a4 4 0 00-5.700 0l-3 3a4 4 0 005.700 5.700l1-1" />,
);
export const CheckIcon = icon(<path d="M5 12.500l4.500 4.500L19 7.500" />);
export const ChevronIcon = icon(<path d="M9 6l6 6-6 6" />);
