import {
  ArrowUp,
  Bell,
  Boxes,
  Camera,
  ChartNoAxesColumn,
  CalendarClock,
  Check,
  CircleHelp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  Download,
  FileScan,
  FileText,
  Flag,
  History,
  ImagePlus,
  LogOut,
  MessageSquareText,
  MessagesSquare,
  Mic,
  Minus,
  Package,
  PackageX,
  Pin,
  Plus,
  ScanBarcode,
  ScanSearch,
  ReceiptEuro,
  Search,
  Settings,
  SprayCan,
  SquarePen,
  Thermometer,
  Trash2,
  TriangleAlert,
  Truck,
  UserRound,
  UsersRound,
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
export const IconProducto = icon(Package);
export const IconAlbaran = icon(FileText);
export const IconBuscar = icon(Search);
export const IconEscanearBuscar = icon(ScanSearch);
export const IconReclamacion = icon(ReceiptEuro);
export const IconConversaciones = icon(MessagesSquare);
export const IconNuevaConversacion = icon(SquarePen);
export const IconFijar = icon(Pin);
export const IconBorrar = icon(Trash2);
export const IconSinFicha = icon(CircleHelp);

export const IconRelevo = icon(MessageSquareText);
export const IconControles = icon(ClipboardList);
export const IconTemperatura = icon(Thermometer);
export const IconLimpieza = icon(SprayCan);
export const IconDescargar = icon(Download);
export const IconCamara = icon(Camera);
export const IconResumen = icon(ChartNoAxesColumn);

export const IconArrowUp = icon(ArrowUp);
export const IconBack = icon(ChevronLeft);
export const IconBell = icon(Bell);
export const IconCheck = icon(Check);
export const IconChevronDown = icon(ChevronDown);
export const IconChevronRight = icon(ChevronRight);
export const IconAjustes = icon(Settings);
export const IconEquipo = icon(UsersRound);
export const IconCuenta = icon(UserRound);
export const IconFlag = icon(Flag);
export const IconFoto = icon(ImagePlus);
export const IconLogout = icon(LogOut);
export const IconMas = icon(Plus);
export const IconMenos = icon(Minus);
export const IconMic = icon(Mic);
export const IconTorch = icon(Zap);
export const IconWarning = icon(TriangleAlert);
