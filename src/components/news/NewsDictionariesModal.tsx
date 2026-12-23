import React, { useState } from 'react';
import { observer } from 'mobx-react-lite';
import { Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import {
  Alert,
  Button,
  IconButton,
  Input,
  Modal,
  SegmentedTabs,
  useToast,
} from '@dmc-ui';
import { useStores } from '../../stores/RootStore';

type DictionaryTab = 'tags' | 'versions';

export interface NewsDictionariesModalProps {
  open: boolean;
  onClose: () => void;
}

export const NewsDictionariesModal: React.FC<NewsDictionariesModalProps> = observer(
  ({ open, onClose }) => {
    const { newsStore } = useStores();
    const { pushToast } = useToast();

    const [activeTab, setActiveTab] = useState<DictionaryTab>('tags');
    const [newName, setNewName] = useState('');
    const [editingId, setEditingId] = useState<number | null>(null);
    const [editingName, setEditingName] = useState('');
    const [localError, setLocalError] = useState<string | null>(null);

    const items = activeTab === 'tags' ? newsStore.tags : newsStore.versions;
    const isTagTab = activeTab === 'tags';

    const switchTab = (key: string) => {
      setActiveTab(key as DictionaryTab);
      setNewName('');
      setEditingId(null);
      setEditingName('');
      setLocalError(null);
    };

    const handleCreate = async (e: React.FormEvent) => {
      e.preventDefault();
      setLocalError(null);
      const res = isTagTab
        ? await newsStore.createTag(newName)
        : await newsStore.createVersion(newName);
      if (res.error) {
        setLocalError(res.error);
        return;
      }
      setNewName('');
      pushToast({
        variant: 'success',
        title: isTagTab ? 'Тег добавлен' : 'Версия добавлена',
      });
    };

    const startEdit = (id: number, name: string) => {
      setEditingId(id);
      setEditingName(name);
      setLocalError(null);
    };

    const cancelEdit = () => {
      setEditingId(null);
      setEditingName('');
      setLocalError(null);
    };

    const handleSaveEdit = async (id: number) => {
      setLocalError(null);
      const err = isTagTab
        ? await newsStore.renameTag(id, editingName)
        : await newsStore.renameVersion(id, editingName);
      if (err) {
        setLocalError(err);
        return;
      }
      setEditingId(null);
      setEditingName('');
      pushToast({
        variant: 'success',
        title: isTagTab ? 'Тег обновлён' : 'Версия обновлена',
      });
    };

    const handleDelete = async (id: number) => {
      setLocalError(null);
      const err = isTagTab
        ? await newsStore.deleteTag(id)
        : await newsStore.deleteVersion(id);
      if (err) {
        setLocalError(err);
        return;
      }
      pushToast({
        variant: 'success',
        title: isTagTab ? 'Тег удалён' : 'Версия удалена',
      });
    };

    return (
      <Modal
        open={open}
        onClose={onClose}
        title="Справочники новостей"
        size="md"
        footer={
          <Button variant="secondary" onClick={onClose}>
            Закрыть
          </Button>
        }
      >
        <div className="flex flex-col gap-4">
          <SegmentedTabs
            value={activeTab}
            onChange={switchTab}
            options={[
              { key: 'tags', label: `Теги (${newsStore.tags.length})` },
              { key: 'versions', label: `Версии ПО (${newsStore.versions.length})` },
            ]}
          />

          {localError ? (
            <Alert
              variant="error"
              message={localError}
              onDismiss={() => setLocalError(null)}
            />
          ) : null}

          <form onSubmit={(e) => void handleCreate(e)} className="flex items-end gap-2">
            <Input
              label={isTagTab ? 'Новый тег' : 'Новая версия ПО'}
              placeholder={isTagTab ? 'Например, релиз' : 'Например, 1.4.2'}
              value={newName}
              onChange={(e) => {
                setNewName(e.target.value);
                if (localError) setLocalError(null);
              }}
              inputSize="sm"
              maxLength={255}
              disabled={newsStore.savingDictionary}
            />
            <Button
              type="submit"
              variant="primary"
              size="sm"
              leftIcon={<Plus className="w-3.5 h-3.5" />}
              loading={newsStore.savingDictionary}
              disabled={!newName.trim()}
            >
              Добавить
            </Button>
          </form>

          <div className="max-h-72 overflow-y-auto divide-y divide-[var(--dmc-color-border)] rounded-[8px] border border-[var(--dmc-color-border)]">
            {items.length === 0 ? (
              <div className="px-4 py-6 text-center text-[13px] text-[var(--dmc-color-text-secondary)]">
                {isTagTab ? 'Тегов пока нет.' : 'Версий ПО пока нет.'}
              </div>
            ) : (
              items.map((item) => {
                const isEditing = editingId === item.id;
                return (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 px-3 py-2"
                  >
                    {isEditing ? (
                      <div className="flex items-center gap-1.5 flex-1">
                        <Input
                          inputSize="sm"
                          value={editingName}
                          onChange={(e) => setEditingName(e.target.value)}
                          maxLength={255}
                          autoFocus
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void handleSaveEdit(item.id);
                            } else if (e.key === 'Escape') {
                              cancelEdit();
                            }
                          }}
                        />
                        <IconButton
                          label="Сохранить"
                          size="sm"
                          variant="secondary"
                          disabled={newsStore.savingDictionary || !editingName.trim()}
                          onClick={() => void handleSaveEdit(item.id)}
                        >
                          <Check className="w-3.5 h-3.5" />
                        </IconButton>
                        <IconButton
                          label="Отмена"
                          size="sm"
                          variant="ghost"
                          onClick={cancelEdit}
                        >
                          <X className="w-3.5 h-3.5" />
                        </IconButton>
                      </div>
                    ) : (
                      <>
                        <span
                          className={`text-[13px] font-medium text-[var(--dmc-color-text-primary)] truncate ${
                            !isTagTab ? 'font-mono' : ''
                          }`}
                        >
                          {item.name}
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          <IconButton
                            label="Переименовать"
                            size="sm"
                            variant="ghost"
                            disabled={newsStore.savingDictionary}
                            onClick={() => startEdit(item.id, item.name)}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </IconButton>
                          <IconButton
                            label="Удалить"
                            size="sm"
                            variant="danger"
                            disabled={newsStore.savingDictionary}
                            onClick={() => void handleDelete(item.id)}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </IconButton>
                        </div>
                      </>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </Modal>
    );
  },
);
