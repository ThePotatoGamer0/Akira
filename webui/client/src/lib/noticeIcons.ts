import {
  ArrowRight,
  Bell,
  Check,
  ChevronRight,
  ExternalLink,
  Fingerprint,
  KeyRound,
  Lock,
  LogIn,
  MessageCircle,
  Newspaper,
  ShieldCheck,
  Sparkles,
  UserRound,
  type LucideIcon,
} from "lucide-react";

/** The only icons a notice action may name. Unknown names fall back to no icon. */
export const NOTICE_ICONS: Record<string, LucideIcon> = {
  KeyRound,
  Fingerprint,
  MessageCircle,
  Newspaper,
  Lock,
  ArrowRight,
  Sparkles,
  ShieldCheck,
  ExternalLink,
  Bell,
  LogIn,
  UserRound,
  ChevronRight,
  Check,
};

export function noticeIcon(name: string | undefined): LucideIcon | null {
  return name ? (NOTICE_ICONS[name] ?? null) : null;
}
