import type { Space } from '@contract/api';
import { useNavigate } from 'react-router';
import { create } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import { useCreateSetlist } from '@/entity/setlist/setlist-api';
import { defineText, useText } from '@/shared/i18n/text';
import { SetlistFormDialog } from './setlist-form-dialog';

interface CreateSetlistDialogState {
  isOpen: boolean;
  space: Space;
  open: (space: Space) => void;
  close: () => void;
}

export const useCreateSetlistDialogStore = create<CreateSetlistDialogState>()(set => ({
  isOpen: false,
  space: 'personal',
  open: space => set({ isOpen: true, space }),
  close: () => set({ isOpen: false }),
}));

const EMPTY_FORM = { name: '', description: '' };

const CREATE_SETLIST_TEXT = defineText({
  'zh-CN': {
    title: '新建谱单',
    submit: '创建',
  },
  en: {
    title: 'New setlist',
    submit: 'Create',
  },
});

/** Mounted once in the root layout so any page can open it through the store. */
export function CreateSetlistDialog() {
  const { isOpen, space, close } = useCreateSetlistDialogStore(useShallow(({ isOpen, space, close }) => ({ isOpen, space, close })));
  const createSetlist = useCreateSetlist();
  const navigate = useNavigate();
  const text = useText(CREATE_SETLIST_TEXT);

  return (
    <SetlistFormDialog
      open={isOpen}
      onOpenChange={open => !open && close()}
      title={text.title}
      submitLabel={text.submit}
      initial={EMPTY_FORM}
      isSubmitting={createSetlist.isPending}
      onSubmit={values => createSetlist.mutate({ space, ...values }, {
        onSuccess: setlist => {
          close();
          navigate(`/setlist/${setlist.id}`);
        },
      })}
    />
  );
}
