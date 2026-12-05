import {
  Gift,
  Heart,
  Home,
  PartyPopper,
  Plane,
  ShoppingCart,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { PLAN_COLORS } from '../constants';
import type { PlanColor, PlanIcon } from '../types';

interface PlanIconBadgeProps {
  icon: PlanIcon;
  color: PlanColor;
  size?: 'sm' | 'md' | 'lg';
}

const ICON_MAP = {
  home: Home,
  party: PartyPopper,
  cart: ShoppingCart,
  plane: Plane,
  gift: Gift,
  wrench: Wrench,
  heart: Heart,
  sparkles: Sparkles,
} as const;

export function PlanIconBadge({ icon, color, size = 'md' }: PlanIconBadgeProps) {
  const IconComponent = ICON_MAP[icon] ?? ShoppingCart;
  const palette = PLAN_COLORS[color] ?? PLAN_COLORS.blue;

  const sizeClasses =
    size === 'sm'
      ? 'w-8 h-8 rounded-xl'
      : size === 'lg'
        ? 'w-12 h-12 rounded-2xl'
        : 'w-10 h-10 rounded-xl';

  const iconSizes = size === 'sm' ? 'w-4 h-4' : size === 'lg' ? 'w-6 h-6' : 'w-5 h-5';

  return (
    <div
      className={`${sizeClasses} ${palette.iconBg} ${palette.iconText} flex items-center justify-center shrink-0`}
    >
      <IconComponent className={iconSizes} strokeWidth={2.1} />
    </div>
  );
}
