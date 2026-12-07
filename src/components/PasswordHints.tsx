import { Check, Circle } from 'lucide-react';
import { getPasswordChecks, validateStrongPassword } from '../utils/auth';

interface PasswordHintsProps {
  password: string;
  showError?: boolean;
}

export function PasswordHints({
  password,
  showError = true,
}: PasswordHintsProps) {
  const checks = getPasswordChecks(password);
  const hasInput = password.length > 0;
  const errorMsg =
    showError && hasInput ? validateStrongPassword(password) : null;

  const items: { ok: boolean; label: string }[] = [
    { ok: checks.minLength, label: 'Минимум 8 символов' },
    {
      ok: checks.hasLetter && checks.hasDigit,
      label: 'Буквы и цифры',
    },
    {
      ok: checks.notPrimitive,
      label: 'Без простых комбинаций (qwerty123, 12345678, password)',
    },
  ];

  return (
    <div className="mt-2 space-y-1.5">
      <div className="space-y-1">
        {items.map((item) => {
          const passed = hasInput && item.ok;
          const failed = hasInput && !item.ok;
          return (
            <div
              key={item.label}
              className={`flex items-center gap-1.5 text-[11px] leading-tight transition-colors ${
                passed
                  ? 'text-emerald-600 font-medium'
                  : failed
                    ? 'text-rose-600'
                    : 'text-slate-400'
              }`}
            >
              {passed ? (
                <Check className="w-3 h-3 shrink-0" />
              ) : (
                <Circle className="w-3 h-3 shrink-0" />
              )}
              <span>{item.label}</span>
            </div>
          );
        })}
      </div>

      {errorMsg && (
        <p className="text-[11px] font-medium text-rose-600">{errorMsg}</p>
      )}
    </div>
  );
}
