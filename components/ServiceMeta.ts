/**
 * Central service metadata — single source of truth for icons, colors,
 * and accent classes used on both the home page Services
 * section and the /services listing page and individual detail pages.
 */
import { Coffee, Wind, Zap, Car, Lightbulb, Bot, Wrench, type LucideIcon } from 'lucide-react';

export type ServiceKey =
  | 'coffeeMachine'
  | 'robotVacuum'
  | 'vacuum'
  | 'microwave'
  | 'hairDryer'
  | 'iron'
  | 'ironAir'
  | 'carCharger'
  | 'homeElectrical';

export interface ServiceMetaItem {
  icon: LucideIcon;
  /** Tailwind text colour for the icon on a light bg */
  iconColor: string;
  /** Tailwind bg colour for the icon container on a light bg */
  iconBg: string;
  /** Tailwind bg colour for accent (dark bg, coloured button) */
  accentBg: string;
  /** Tailwind text colour for accent text / links */
  accentText: string;
}

const SERVICE_META: Record<ServiceKey, ServiceMetaItem> = {
  coffeeMachine: {
    icon: Coffee,
    iconColor: 'text-blue-500',
    iconBg: 'bg-blue-50',
    accentBg: 'bg-blue-600',
    accentText: 'text-blue-600',
  },
  robotVacuum: {
    icon: Bot,
    iconColor: 'text-cyan-500',
    iconBg: 'bg-cyan-50',
    accentBg: 'bg-cyan-600',
    accentText: 'text-cyan-600',
  },
  vacuum: {
    icon: Wind,
    iconColor: 'text-purple-500',
    iconBg: 'bg-purple-50',
    accentBg: 'bg-purple-600',
    accentText: 'text-purple-600',
  },
  microwave: {
    icon: Zap,
    iconColor: 'text-orange-500',
    iconBg: 'bg-orange-50',
    accentBg: 'bg-orange-500',
    accentText: 'text-orange-600',
  },
  hairDryer: {
    icon: Wind,
    iconColor: 'text-pink-500',
    iconBg: 'bg-pink-50',
    accentBg: 'bg-pink-500',
    accentText: 'text-pink-600',
  },
  iron: {
    icon: Zap,
    iconColor: 'text-indigo-500',
    iconBg: 'bg-indigo-50',
    accentBg: 'bg-indigo-500',
    accentText: 'text-indigo-600',
  },
  ironAir: {
    icon: Zap,
    iconColor: 'text-teal-500',
    iconBg: 'bg-teal-50',
    accentBg: 'bg-teal-500',
    accentText: 'text-teal-600',
  },
  carCharger: {
    icon: Car,
    iconColor: 'text-green-500',
    iconBg: 'bg-green-50',
    accentBg: 'bg-green-500',
    accentText: 'text-green-600',
  },
  homeElectrical: {
    icon: Lightbulb,
    iconColor: 'text-yellow-500',
    iconBg: 'bg-yellow-50',
    accentBg: 'bg-yellow-500',
    accentText: 'text-yellow-600',
  },
};

const defaultMeta = { ...SERVICE_META.coffeeMachine, icon: Wrench };

export function serviceMeta(key?: ServiceKey | null): ServiceMetaItem {
  return key ? SERVICE_META[key] ?? defaultMeta : defaultMeta;
}
