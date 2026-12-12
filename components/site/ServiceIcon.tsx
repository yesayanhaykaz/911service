import { BatteryCharging, Bot, Cctv, Coffee, Wrench, Zap, type LucideIcon } from 'lucide-react';

/** Icons for the main services, by URL slug. Services added later in the console get a wrench. */
const icons: Record<string, LucideIcon> = {
  'kofei-aparatneri-veranorogum': Coffee,
  'elektriki-carayutyun': Zap,
  'robot-poshekulneri-veranorogum': Bot,
  'elektromeqenaneri-licqavorichner': BatteryCharging,
  'tesaxcikneri-texadrum': Cctv,
};

export function serviceIcon(slug: string): LucideIcon {
  return icons[slug] || Wrench;
}

export default function ServiceIcon({ slug, className }: { slug: string; className?: string }) {
  const Icon = serviceIcon(slug);
  return <Icon className={className} aria-hidden strokeWidth={1.75} />;
}
