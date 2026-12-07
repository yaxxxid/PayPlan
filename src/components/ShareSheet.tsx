import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Crown,
  Eye,
  Link2,
  Loader2,
  Lock,
  LogOut,
  Pencil,
  RefreshCw,
  Trash2,
  Users,
} from 'lucide-react';
import {
  fetchShareDetails,
  regenerateShareLinkInDb,
  removeMemberInDb,
  setShareAccessModeInDb,
  updateMemberRoleInDb,
} from '../lib/payplanApi';
import { supabase } from '../lib/supabase';
import type {
  ListMemberInfo,
  ListRole,
  ShareLink,
  ShareRole,
  ShoppingList,
} from '../types';
import { BottomSheet } from './BottomSheet';

interface ShareSheetProps {
  isOpen: boolean;
  onClose: () => void;
  plan: ShoppingList;
  userRole: ListRole;
  currentUserId: string;
  membersVersion?: number;
  onNotify: (message: string, tone?: 'info' | 'success') => void;
  onMembersChanged: (listId: string, count: number) => void;
  onLeaveList?: (listId: string) => Promise<void> | void;
}

const ROLE_LABELS: Record<ListRole, string> = {
  owner: 'Владелец',
  editor: 'Редактор',
  viewer: 'Просмотр',
};

function formatMemberLabel(member: ListMemberInfo): string {
  if (member.username && member.username.trim()) {
    return member.username.trim();
  }
  if (member.email) {
    return member.email.replace(/@payplan\.app$/i, '');
  }
  return member.userId.slice(0, 8);
}

export function ShareSheet({
  isOpen,
  onClose,
  plan,
  userRole,
  currentUserId,
  membersVersion = 0,
  onNotify,
  onMembersChanged,
  onLeaveList,
}: ShareSheetProps) {
  const isOwner = userRole === 'owner';

  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState(false);
  const [members, setMembers] = useState<ListMemberInfo[]>([]);
  const [activeLink, setActiveLink] = useState<ShareLink | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);

  const loadData = useCallback(async () => {
    if (!supabase) return;
    setLoading(true);
    setLoadError(null);
    try {
      const data = await fetchShareDetails(supabase, plan.id, isOwner);
      setMembers(data.members);
      setActiveLink(data.activeLink);
      onMembersChanged(plan.id, data.members.length);
    } catch (err) {
      console.error('[PayPlan] fetchShareDetails error:', err);
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code?: unknown }).code ?? '')
          : '';
      if (code === 'PGRST202') {
        setLoadError(
          'Функция get_list_members_with_email не найдена в кэше Supabase. Выполните файл supabase_stage4.sql в Supabase SQL Editor (включая notify pgrst, \'reload schema\') и нажмите «Повторить».'
        );
      } else {
        setLoadError('Не удалось загрузить настройки доступа.');
      }
      onNotify('Не удалось загрузить настройки доступа');
    } finally {
      setLoading(false);
    }
  }, [plan.id, isOwner, onNotify, onMembersChanged]);

  useEffect(() => {
    if (!isOpen) {
      setCopied(false);
      setConfirmLeave(false);
      return;
    }
    loadData();
  }, [isOpen, membersVersion, loadData]);

  const accessMode: 'closed' | ShareRole = activeLink
    ? activeLink.role
    : 'closed';

  const inviteUrl = activeLink
    ? `${window.location.origin}/invite/${activeLink.token}`
    : '';

  const handleModeChange = async (mode: 'closed' | ShareRole) => {
    if (!supabase || !isOwner || busyAction || mode === accessMode) return;
    setBusyAction(true);
    try {
      const nextLink = await setShareAccessModeInDb(supabase, plan.id, mode);
      setActiveLink(nextLink);
      setCopied(false);
      if (mode === 'closed') {
        onNotify('Доступ по ссылке закрыт');
      } else if (mode === 'viewer') {
        onNotify('Включён доступ на просмотр по ссылке', 'success');
      } else {
        onNotify('Включено редактирование по ссылке', 'success');
      }
    } catch (err) {
      console.error('[PayPlan] setShareAccessMode error:', err);
      onNotify('Не удалось обновить доступ по ссылке');
    } finally {
      setBusyAction(false);
    }
  };

  const handleRegenerate = async () => {
    if (!supabase || !isOwner || !activeLink || busyAction) return;
    setBusyAction(true);
    try {
      const nextLink = await regenerateShareLinkInDb(
        supabase,
        plan.id,
        activeLink.role
      );
      setActiveLink(nextLink);
      setCopied(false);
      onNotify('Создана новая ссылка (старая отключена)', 'success');
    } catch (err) {
      console.error('[PayPlan] regenerateShareLink error:', err);
      onNotify('Не удалось перегенерировать ссылку');
    } finally {
      setBusyAction(false);
    }
  };

  const handleCopy = async () => {
    if (!inviteUrl) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      onNotify('Ссылка скопирована', 'success');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      onNotify('Скопируйте ссылку вручную из поля');
    }
  };

  const handleToggleMemberRole = async (member: ListMemberInfo) => {
    if (!supabase || !isOwner || member.role === 'owner' || busyAction) return;
    const nextRole: ShareRole = member.role === 'editor' ? 'viewer' : 'editor';
    const prevMembers = members;

    setMembers((prev) =>
      prev.map((m) => (m.userId === member.userId ? { ...m, role: nextRole } : m))
    );
    setBusyAction(true);

    try {
      await updateMemberRoleInDb(supabase, plan.id, member.userId, nextRole);
      onNotify(
        `Роль обновлена: ${ROLE_LABELS[nextRole]}`,
        'success'
      );
    } catch (err) {
      console.error('[PayPlan] updateMemberRole error:', err);
      setMembers(prevMembers);
      onNotify('Не удалось изменить роль участника');
    } finally {
      setBusyAction(false);
    }
  };

  const handleRemoveMember = async (member: ListMemberInfo) => {
    if (!supabase || !isOwner || member.role === 'owner' || busyAction) return;
    const prevMembers = members;
    const nextMembers = members.filter((m) => m.userId !== member.userId);

    setMembers(nextMembers);
    setBusyAction(true);

    try {
      await removeMemberInDb(supabase, plan.id, member.userId);
      onMembersChanged(plan.id, nextMembers.length);
      onNotify('Участник удалён из плана');
    } catch (err) {
      console.error('[PayPlan] removeMember error:', err);
      setMembers(prevMembers);
      onNotify('Не удалось удалить участника');
    } finally {
      setBusyAction(false);
    }
  };

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      title={`Доступ: ${plan.title}`}
    >
      {loading ? (
        <div className="py-10 flex flex-col items-center justify-center gap-2 text-slate-500">
          <Loader2 className="w-6 h-6 animate-spin" />
          <span className="text-xs font-medium">Загрузка настроек доступа...</span>
        </div>
      ) : loadError ? (
        <div className="py-6 px-4 text-center space-y-3 rounded-2xl bg-rose-50 border border-rose-200">
          <p className="text-xs text-rose-800 leading-relaxed">{loadError}</p>
          <button
            type="button"
            onClick={loadData}
            className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors"
          >
            Повторить
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Owner: Link Access Controls */}
          {isOwner ? (
            <div className="space-y-3">
              <span className="block text-xs font-semibold uppercase tracking-wider text-slate-500">
                Доступ по ссылке
              </span>

              <div className="space-y-2">
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => handleModeChange('closed')}
                  className={`w-full flex items-center gap-3 px-3.5 py-3 rounded-2xl border text-left transition-all ${
                    accessMode === 'closed'
                      ? 'border-slate-900 bg-slate-900 text-white shadow-sm'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Lock
                    className={`w-4 h-4 shrink-0 ${
                      accessMode === 'closed' ? 'text-white' : 'text-slate-400'
                    }`}
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold leading-tight">
                      Доступ закрыт
                    </p>
                    <p
                      className={`text-xs mt-0.5 ${
                        accessMode === 'closed' ? 'text-slate-300' : 'text-slate-400'
                      }`}
                    >
                      Новые пользователи не смогут войти по ссылке
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => handleModeChange('viewer')}
                  className={`w-full flex items-center gap-3 px-3.5 py-3 rounded-2xl border text-left transition-all ${
                    accessMode === 'viewer'
                      ? 'border-blue-600 bg-blue-50 text-blue-950 ring-1 ring-blue-600'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Eye
                    className={`w-4 h-4 shrink-0 ${
                      accessMode === 'viewer' ? 'text-blue-600' : 'text-slate-400'
                    }`}
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold leading-tight">
                      По ссылке можно смотреть
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Участники смогут только просматривать покупки и ссылки
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => handleModeChange('editor')}
                  className={`w-full flex items-center gap-3 px-3.5 py-3 rounded-2xl border text-left transition-all ${
                    accessMode === 'editor'
                      ? 'border-emerald-600 bg-emerald-50 text-emerald-950 ring-1 ring-emerald-600'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Pencil
                    className={`w-4 h-4 shrink-0 ${
                      accessMode === 'editor' ? 'text-emerald-600' : 'text-slate-400'
                    }`}
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold leading-tight">
                      По ссылке можно редактировать
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Добавление, редактирование, вычеркивание и удаление товаров
                    </p>
                  </div>
                </button>
              </div>

              {/* Active Invite Link Box */}
              {activeLink && (
                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
                  <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs text-slate-600">
                    <Link2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                    <span className="truncate select-all font-mono">
                      {inviteUrl}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={handleCopy}
                      className="py-2.5 px-3 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 active:scale-[0.98] transition-all flex items-center justify-center gap-1.5"
                    >
                      {copied ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                          <span>Скопировано</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Скопировать ссылку</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={handleRegenerate}
                      className="py-2.5 px-3 rounded-xl bg-white border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-100 active:scale-[0.98] disabled:opacity-50 transition-all flex items-center justify-center gap-1.5"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${busyAction ? 'animate-spin' : ''}`}
                      />
                      <span>Перегенерировать</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="px-3.5 py-3 rounded-2xl bg-slate-100 border border-slate-200/80 text-xs text-slate-600 flex items-center justify-between">
              <span>Ваша роль в этом плане:</span>
              <span className="px-2.5 py-1 rounded-full bg-white text-slate-800 font-semibold border border-slate-200">
                {ROLE_LABELS[userRole]}
              </span>
            </div>
          )}

          {/* Members List */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <Users className="w-3.5 h-3.5" />
                Участники ({members.length})
              </span>
            </div>

            {members.length === 0 ? (
              <p className="text-xs text-slate-400 py-2">
                Участников пока нет
              </p>
            ) : (
              <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white overflow-hidden">
                {members.map((member) => {
                  const isSelf = member.userId === currentUserId;
                  const isMemberOwner = member.role === 'owner';

                  return (
                    <div
                      key={member.userId}
                      className="flex items-center justify-between gap-2 px-3.5 py-2.5"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          {isMemberOwner && (
                            <Crown className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                          )}
                          <span className="text-sm font-medium text-slate-900 truncate">
                            {formatMemberLabel(member)}
                          </span>
                          {isSelf && (
                            <span className="text-[11px] font-medium text-slate-400 shrink-0">
                              (вы)
                            </span>
                          )}
                        </div>
                        {!isOwner || isMemberOwner ? (
                          <span className="text-[11px] text-slate-500">
                            {ROLE_LABELS[member.role]}
                          </span>
                        ) : null}
                      </div>

                      {isOwner && !isMemberOwner ? (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => handleToggleMemberRole(member)}
                            title="Нажмите, чтобы переключить роль (Редактор / Просмотр)"
                            className={`px-2.5 py-1 rounded-xl text-xs font-semibold border transition-colors ${
                              member.role === 'editor'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                                : 'bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100'
                            }`}
                          >
                            {ROLE_LABELS[member.role]}
                          </button>

                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => handleRemoveMember(member)}
                            title="Удалить участника"
                            aria-label={`Удалить участника ${formatMemberLabel(member)}`}
                            className="w-8 h-8 rounded-xl flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ) : (
                        <span
                          className={`px-2.5 py-1 rounded-xl text-xs font-semibold border shrink-0 ${
                            isMemberOwner
                              ? 'bg-amber-50 text-amber-700 border-amber-200'
                              : member.role === 'editor'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-slate-100 text-slate-600 border-slate-200'
                          }`}
                        >
                          {ROLE_LABELS[member.role]}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Invited Member: Leave List */}
          {!isOwner && onLeaveList && (
            <div className="pt-3 border-t border-slate-100">
              {confirmLeave ? (
                <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 space-y-2.5">
                  <p className="text-xs text-rose-800 leading-relaxed font-medium">
                    Выйти из списка «{plan.title}»? Список исчезнет только у
                    вас, а у владельца сохранится.
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => setConfirmLeave(false)}
                      className="py-2 px-3 rounded-xl bg-white border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50 transition-colors"
                    >
                      Отмена
                    </button>
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={async () => {
                        setBusyAction(true);
                        try {
                          await onLeaveList(plan.id);
                        } finally {
                          setBusyAction(false);
                        }
                      }}
                      className="py-2 px-3 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 active:scale-[0.98] transition-all flex items-center justify-center gap-1.5 disabled:opacity-60"
                    >
                      {busyAction ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <LogOut className="w-3.5 h-3.5" />
                      )}
                      <span>Да, выйти</span>
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => setConfirmLeave(true)}
                  className="w-full py-3 px-4 rounded-2xl border border-rose-200 bg-rose-50/70 text-rose-700 hover:bg-rose-100/80 text-sm font-semibold active:scale-[0.99] transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Выйти из списка</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </BottomSheet>
  );
}
