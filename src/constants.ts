import type {
  LargeStatus,
  PlanColor,
  PlanIcon,
  Priority,
  PriorityFilter,
  WishlistPriority,
  WishlistVisibilityMode,
} from './types';

export const PRIORITY_FILTERS: {
  id: PriorityFilter;
  label: string;
}[] = [
  { id: 'all', label: 'Все' },
  { id: 'today', label: 'Сегодня' },
  { id: 'planned', label: 'В планах' },
  { id: 'low', label: 'Не горит' },
];

export const PRIORITY_META: Record<
  Priority,
  {
    label: string;
    badgeClass: string;
    dotClass: string;
    chipActiveClass: string;
    order: number;
  }
> = {
  today: {
    label: 'Сегодня',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    dotClass: 'bg-rose-500',
    chipActiveClass: 'bg-rose-600 text-white border-rose-600 shadow-sm shadow-rose-200',
    order: 0,
  },
  planned: {
    label: 'В планах',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
    dotClass: 'bg-blue-500',
    chipActiveClass: 'bg-blue-600 text-white border-blue-600 shadow-sm shadow-blue-200',
    order: 1,
  },
  low: {
    label: 'Не горит',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
    dotClass: 'bg-slate-400',
    chipActiveClass: 'bg-slate-700 text-white border-slate-700 shadow-sm shadow-slate-200',
    order: 2,
  },
};

export const LARGE_STATUS_META: Record<
  LargeStatus,
  {
    label: string;
    badgeClass: string;
  }
> = {
  research: {
    label: 'Изучаем',
    badgeClass: 'bg-violet-50 text-violet-700 border-violet-200',
  },
  saving: {
    label: 'Копим',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  ready: {
    label: 'Готовы брать',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
};

export const PLAN_COLORS: Record<
  PlanColor,
  {
    label: string;
    iconBg: string;
    iconText: string;
    accentBar: string;
    swatch: string;
    ring: string;
  }
> = {
  blue: {
    label: 'Синий',
    iconBg: 'bg-blue-50',
    iconText: 'text-blue-600',
    accentBar: 'bg-blue-600',
    swatch: 'bg-blue-500',
    ring: 'ring-blue-500',
  },
  emerald: {
    label: 'Изумрудный',
    iconBg: 'bg-emerald-50',
    iconText: 'text-emerald-600',
    accentBar: 'bg-emerald-600',
    swatch: 'bg-emerald-500',
    ring: 'ring-emerald-500',
  },
  amber: {
    label: 'Янтарный',
    iconBg: 'bg-amber-50',
    iconText: 'text-amber-600',
    accentBar: 'bg-amber-500',
    swatch: 'bg-amber-500',
    ring: 'ring-amber-500',
  },
  rose: {
    label: 'Розовый',
    iconBg: 'bg-rose-50',
    iconText: 'text-rose-600',
    accentBar: 'bg-rose-500',
    swatch: 'bg-rose-500',
    ring: 'ring-rose-500',
  },
  violet: {
    label: 'Фиолетовый',
    iconBg: 'bg-violet-50',
    iconText: 'text-violet-600',
    accentBar: 'bg-violet-600',
    swatch: 'bg-violet-500',
    ring: 'ring-violet-500',
  },
  slate: {
    label: 'Графит',
    iconBg: 'bg-slate-100',
    iconText: 'text-slate-700',
    accentBar: 'bg-slate-700',
    swatch: 'bg-slate-600',
    ring: 'ring-slate-600',
  },
};

export const PLAN_ICON_OPTIONS: { id: PlanIcon; label: string }[] = [
  { id: 'home', label: 'Дом' },
  { id: 'party', label: 'Праздник' },
  { id: 'cart', label: 'Покупки' },
  { id: 'plane', label: 'Поездка' },
  { id: 'gift', label: 'Подарки' },
  { id: 'wrench', label: 'Ремонт' },
  { id: 'heart', label: 'Семья' },
  { id: 'sparkles', label: 'Разное' },
];

export const WISHLIST_PRIORITY_META: Record<
  WishlistPriority,
  {
    label: string;
    badgeClass: string;
    dotClass: string;
    chipActiveClass: string;
    order: number;
  }
> = {
  really_want: {
    label: 'Очень хочу',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    dotClass: 'bg-rose-500',
    chipActiveClass:
      'bg-rose-600 text-white border-rose-600 shadow-sm shadow-rose-200',
    order: 0,
  },
  want: {
    label: 'Хочу',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
    dotClass: 'bg-blue-500',
    chipActiveClass:
      'bg-blue-600 text-white border-blue-600 shadow-sm shadow-blue-200',
    order: 1,
  },
  nice_to_have: {
    label: 'Будет приятно',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
    dotClass: 'bg-slate-400',
    chipActiveClass:
      'bg-slate-700 text-white border-slate-700 shadow-sm shadow-slate-200',
    order: 2,
  },
};

export const WISHLIST_VISIBILITY_META: Record<
  WishlistVisibilityMode,
  {
    label: string;
    description: string;
  }
> = {
  surprise: {
    label: 'Сюрприз',
    description: 'Брони полностью скрыты от вас',
  },
  status_only: {
    label: 'Только статус',
    description: 'Видно только «Забронировано» без имени',
  },
  full: {
    label: 'Видеть всё',
    description: 'Видно «Забронировано: Имя»',
  },
};

export const NO_AUTOFILL_TEXT_INPUT_PROPS = {
  type: 'search',
  autoComplete: 'off',
  autoCorrect: 'on',
  'aria-autocomplete': 'none',
  'data-lpignore': 'true',
  'data-1p-ignore': 'true',
  'data-bwignore': 'true',
  'data-form-type': 'other',
} as const;

export const NO_AUTOFILL_RAW_INPUT_PROPS = {
  type: 'search',
  autoComplete: 'off',
  autoCapitalize: 'none',
  autoCorrect: 'off',
  spellCheck: false,
  'aria-autocomplete': 'none',
  'data-lpignore': 'true',
  'data-1p-ignore': 'true',
  'data-bwignore': 'true',
  'data-form-type': 'other',
} as const;

export const NO_AUTOFILL_TEXTAREA_PROPS = {
  autoComplete: 'off',
  autoCorrect: 'on',
  'data-lpignore': 'true',
  'data-1p-ignore': 'true',
  'data-bwignore': 'true',
  'data-form-type': 'other',
} as const;
