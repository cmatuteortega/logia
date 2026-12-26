import {
  ArrowUp,
  Bell,
  Boxes,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  FileScan,
  Flag,
  History,
  ImagePlus,
  LogOut,
  Mic,
  Minus,
  PackageX,
  Plus,
  ScanBarcode,
  TriangleAlert,
  Truck,
  UserRound,
  Zap,
  type LucideIcon,
} from 'lucide-react';

type P = { size?: number; strokeWidth?: number };

/** Every icon goes through here so size and stroke stay the same across screens. */
const icon = (Icon: LucideIcon) =>
  function AppIcon({ size = 24, strokeWidth = 1.75 }: P) {
    return <Icon size={size} strokeWidth={strokeWidth} aria-hidden style={{ flexShrink: 0 }} />;
  };

export const IconRecepcionar = icon(FileScan);
export const IconRevisar = icon(ClipboardCheck);
export const IconRotura = icon(PackageX);
export const IconCantidades = icon(Boxes);
export const IconCaducidades = icon(CalendarClock);
export const IconEtiqueta = icon(ScanBarcode);
export const IconConductor = icon(Truck);
export const IconRecepciones = icon(History);

export const IconArrowUp = icon(ArrowUp);
export const IconBack = icon(ChevronLeft);
export const IconBell = icon(Bell);
export const IconCheck = icon(Check);
export const IconChevronDown = icon(ChevronDown);
export const IconChevronRight = icon(ChevronRight);
export const IconCuenta = icon(UserRound);
export const IconFlag = icon(Flag);
export const IconFoto = icon(ImagePlus);
export const IconLogout = icon(LogOut);
export const IconMas = icon(Plus);
export const IconMenos = icon(Minus);
export const IconMic = icon(Mic);
export const IconTorch = icon(Zap);
export const IconWarning = icon(TriangleAlert);

/** The "destello" the user picked over the sparkle. */
export const IconDestello = ({ size = 18, strokeWidth = 1.75 }: P) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    aria-hidden
  >
    <path d="M12 4v16" />
    <path d="M4 12h16" />
    <path d="M6.5 6.5l11 11" />
    <path d="M17.5 6.5l-11 11" />
  </svg>
);
