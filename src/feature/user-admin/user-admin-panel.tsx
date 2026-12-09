import { ACCOUNT_MAX_LENGTH, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH, type ManagedUserView } from '@contract/api';
import { Ellipsis, KeyRound, Trash2, UserPlus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { UserAvatar } from '@/entity/user/user-avatar';
import { COMMON_TEXT } from '@/shared/i18n/common-text';
import { readText, useText } from '@/shared/i18n/text';
import { runUndoable } from '@/shared/lib/undoable';
import { Button, IconButton } from '@/shared/ui/button';
import { confirmDeletion } from '@/shared/ui/confirm-dialog';
import { Dialog } from '@/shared/ui/dialog';
import { Field, TextInput } from '@/shared/ui/form-field';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/shared/ui/menu';
import { ScrollArea } from '@/shared/ui/scroll-area';
import { Skeleton, SkeletonRegion, skeletonKeys } from '@/shared/ui/skeleton';
import { deleteUser, hideUserFromList, refreshUserList, useCreateUser, useResetUserPassword, useUserList } from './user-admin-api';
import { USER_ADMIN_TEXT } from './user-admin-text';

async function removeUserWithUndo(user: ManagedUserView) {
  const text = readText(USER_ADMIN_TEXT);
  if (!await confirmDeletion({ title: text.confirmDelete(user.account), description: text.deleteCost })) return;
  runUndoable({
    message: text.deleted(user.account),
    hide: () => hideUserFromList(user.id),
    commit: () => deleteUser(user.id),
    refresh: refreshUserList,
  });
}

function CreateUserDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const text = useText(USER_ADMIN_TEXT);
  const commonText = useText(COMMON_TEXT);
  const createUser = useCreateUser();
  const [account, setAccount] = useState('');
  const [password, setPassword] = useState('');

  useEffect(() => {
    if (!open) return;
    setAccount('');
    setPassword('');
  }, [open]);

  const canCreate = account.trim().length > 0 && password.length >= PASSWORD_MIN_LENGTH && !createUser.isPending;
  const create = () => {
    if (!canCreate) return;
    createUser.mutate({ account: account.trim(), password }, {
      onSuccess: () => onOpenChange(false),
    });
  };

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={text.newUser}
      footer={(
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>{commonText.cancel}</Button>
          <Button variant="primary" disabled={!canCreate} onClick={create}>{text.create}</Button>
        </>
      )}
    >
      <form className="space-y-4 pb-2" onSubmit={event => { event.preventDefault(); create(); }}>
        <Field label={text.username} required>
          <TextInput autoFocus autoCapitalize="none" spellCheck={false} autoComplete="off" maxLength={ACCOUNT_MAX_LENGTH} value={account} onChange={event => setAccount(event.target.value)} />
        </Field>
        <Field label={text.password} required>
          <TextInput type="password" autoComplete="new-password" maxLength={PASSWORD_MAX_LENGTH} value={password} onChange={event => setPassword(event.target.value)} />
        </Field>
        <p className="text-caption text-fg-quiet">{text.passwordHint}</p>
      </form>
    </Dialog>
  );
}

function ResetPasswordDialog({ user, onClose }: { user: ManagedUserView | null; onClose: () => void }) {
  const text = useText(USER_ADMIN_TEXT);
  const commonText = useText(COMMON_TEXT);
  const resetPassword = useResetUserPassword();
  const [password, setPassword] = useState('');

  useEffect(() => setPassword(''), [user]);

  const canSave = user !== null && password.length >= PASSWORD_MIN_LENGTH && !resetPassword.isPending;
  const save = () => {
    if (!canSave) return;
    resetPassword.mutate({ userId: user.id, password }, {
      onSuccess: onClose,
    });
  };

  return (
    <Dialog
      open={user !== null}
      onOpenChange={open => !open && onClose()}
      title={user ? text.resetTitle(user.account) : ''}
      footer={(
        <>
          <Button variant="ghost" onClick={onClose}>{commonText.cancel}</Button>
          <Button variant="primary" disabled={!canSave} onClick={save}>{commonText.save}</Button>
        </>
      )}
    >
      <form className="space-y-2 pb-2" onSubmit={event => { event.preventDefault(); save(); }}>
        <Field label={text.newPassword} required>
          <TextInput autoFocus type="password" autoComplete="new-password" maxLength={PASSWORD_MAX_LENGTH} value={password} onChange={event => setPassword(event.target.value)} />
        </Field>
        <p className="text-caption text-fg-quiet">{text.passwordHint}</p>
      </form>
    </Dialog>
  );
}

const USER_ROW_SKELETON_COUNT = 2;
// A half-visible last row hints that the list scrolls.
const VISIBLE_USER_ROWS = 4.72;
// One UserRow: py-3 (1.5rem) around the size-9 avatar (2.25rem), plus the 1px divider between rows.
const USER_LIST_MAX_HEIGHT = `calc(${VISIBLE_USER_ROWS} * 3.75rem + ${Math.floor(VISIBLE_USER_ROWS)}px)`;

function UserRowSkeleton() {
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <Skeleton className="size-9 rounded-full" />
      <Skeleton className="h-4 w-32" />
    </div>
  );
}

function UserRow({ user, onResetPassword }: { user: ManagedUserView; onResetPassword: () => void }) {
  const text = useText(USER_ADMIN_TEXT);
  const commonText = useText(COMMON_TEXT);
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <UserAvatar account={user.account} avatar={user.avatar} className="size-9" />
      <span className="min-w-0 flex-1 truncate text-body font-medium text-fg">{user.account}</span>
      <Menu>
        <MenuTrigger asChild>
          <IconButton label={commonText.moreActions} className="size-9"><Ellipsis /></IconButton>
        </MenuTrigger>
        <MenuContent>
          <MenuItem icon={<KeyRound />} onSelect={onResetPassword}>{text.resetPassword}</MenuItem>
          <MenuItem icon={<Trash2 />} tone="danger" onSelect={() => void removeUserWithUndo(user)}>{text.deleteUser}</MenuItem>
        </MenuContent>
      </Menu>
    </div>
  );
}

/** Root-only list of the other accounts, with create, password reset and delete. */
export function UserAdminPanel() {
  const text = useText(USER_ADMIN_TEXT);
  const users = useUserList();
  const [isCreating, setIsCreating] = useState(false);
  const [resetting, setResetting] = useState<ManagedUserView | null>(null);

  return (
    <section className="mb-8">
      <div className="mb-2.5 flex items-center justify-between px-1">
        <h3 className="text-caption font-semibold text-fg-quiet">{text.title}</h3>
        <Button size="sm" variant="ghost" className="text-score hover:bg-score-soft hover:text-score" onClick={() => setIsCreating(true)}>
          <UserPlus />
          {text.newUser}
        </Button>
      </div>
      <ScrollArea className="rounded-panel border border-border bg-surface" style={{ maxHeight: USER_LIST_MAX_HEIGHT }}>
        <div className="divide-y divide-border">
          {users.isPending && (
            <SkeletonRegion className="divide-y divide-border">
              {skeletonKeys(USER_ROW_SKELETON_COUNT).map(key => <UserRowSkeleton key={key} />)}
            </SkeletonRegion>
          )}
          {users.data?.length === 0 && <p className="px-4 py-6 text-center text-subhead text-fg-quiet">{text.noUsers}</p>}
          {users.data?.map(user => <UserRow key={user.id} user={user} onResetPassword={() => setResetting(user)} />)}
        </div>
      </ScrollArea>
      <CreateUserDialog open={isCreating} onOpenChange={setIsCreating} />
      <ResetPasswordDialog user={resetting} onClose={() => setResetting(null)} />
    </section>
  );
}
