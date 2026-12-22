import React, { useEffect, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import {
  ChevronDown,
  ChevronRight,
  Folder,
  FolderOpen,
  Home,
  Loader2,
  PanelLeftClose,
} from 'lucide-react';
import { useStores } from '../../stores/RootStore';
import type { FolderItem } from '../../types/api';

const AUTO_EXPAND_DELAY_MS = 600;
const ROOT_KEY = '__ROOT__';

export interface FolderTreePanelProps {
  canWrite: boolean;
  onCollapse: () => void;
  onDropItems: (targetFolderId: string | null) => void;
  isDraggingInternal: boolean;
}

interface TreeNodeProps {
  folder: FolderItem;
  depth: number;
  canWrite: boolean;
  isDraggingInternal: boolean;
  dropTargetKey: string | null;
  setDropTargetKey: (key: string | null) => void;
  onDropItems: (targetFolderId: string | null) => void;
}

const TreeNode: React.FC<TreeNodeProps> = observer(
  ({
    folder,
    depth,
    canWrite,
    isDraggingInternal,
    dropTargetKey,
    setDropTargetKey,
    onDropItems,
  }) => {
    const { filesStore } = useStores();
    const expandTimerRef = useRef<number | null>(null);

    const isExpanded = Boolean(filesStore.treeExpanded[folder.id]);
    const isLoading = Boolean(filesStore.treeLoading[folder.id]);
    const isLoaded = Boolean(filesStore.treeLoaded[folder.id]);
    const children = filesStore.treeChildren[folder.id] ?? [];
    const isActive = filesStore.currentFolderId === folder.id;
    const isDropTarget = dropTargetKey === folder.id;

    useEffect(() => {
      return () => {
        if (expandTimerRef.current !== null) {
          window.clearTimeout(expandTimerRef.current);
        }
      };
    }, []);

    const clearExpandTimer = () => {
      if (expandTimerRef.current !== null) {
        window.clearTimeout(expandTimerRef.current);
        expandTimerRef.current = null;
      }
    };

    const handleDragOver = (e: React.DragEvent) => {
      if (!canWrite || !isDraggingInternal) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      if (dropTargetKey !== folder.id) {
        setDropTargetKey(folder.id);
      }
      if (!isExpanded && expandTimerRef.current === null) {
        expandTimerRef.current = window.setTimeout(() => {
          expandTimerRef.current = null;
          void filesStore.expandTreeFolder(folder.id);
        }, AUTO_EXPAND_DELAY_MS);
      }
    };

    const handleDragLeave = () => {
      clearExpandTimer();
      if (dropTargetKey === folder.id) {
        setDropTargetKey(null);
      }
    };

    const handleDrop = (e: React.DragEvent) => {
      if (!canWrite || !isDraggingInternal) return;
      e.preventDefault();
      e.stopPropagation();
      clearExpandTimer();
      setDropTargetKey(null);
      onDropItems(folder.id);
    };

    const showChevron = !isLoaded || children.length > 0 || isLoading;

    return (
      <div>
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          style={{ paddingLeft: `${8 + depth * 14}px` }}
          className={`group flex items-center gap-1 pr-2 h-8 rounded-[6px] text-[13px] transition-colors select-none cursor-pointer ${
            isDropTarget
              ? 'bg-[#2196f3]/20 text-[var(--dmc-color-text-primary)] ring-1 ring-[#2196f3]/70'
              : isActive
                ? 'bg-[var(--dmc-color-focus-bg)] text-[#2196f3] font-medium'
                : 'text-[var(--dmc-color-text-primary)] hover:bg-[var(--dmc-color-surface-subtle)]'
          }`}
          onClick={() => void filesStore.navigateToFolderFromTree(folder.id)}
          title={folder.name}
        >
          <button
            type="button"
            aria-label={isExpanded ? 'Свернуть папку' : 'Раскрыть папку'}
            onClick={(e) => {
              e.stopPropagation();
              void filesStore.toggleTreeFolder(folder.id);
            }}
            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded hover:bg-[var(--dmc-color-border)]/50 text-[var(--dmc-color-text-secondary)] ${
              showChevron ? '' : 'invisible pointer-events-none'
            }`}
          >
            {isLoading ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : isExpanded ? (
              <ChevronDown className="w-3.5 h-3.5" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5" />
            )}
          </button>

          {isExpanded || isActive ? (
            <FolderOpen className="w-4 h-4 shrink-0 text-[#2196f3]" />
          ) : (
            <Folder className="w-4 h-4 shrink-0 text-[#2196f3]/85 fill-[#2196f3]/15" />
          )}

          <span className="truncate">{folder.name}</span>
        </div>

        {isExpanded && children.length > 0 ? (
          <div className="flex flex-col gap-0.5 mt-0.5">
            {children.map((child) => (
              <TreeNode
                key={child.id}
                folder={child}
                depth={depth + 1}
                canWrite={canWrite}
                isDraggingInternal={isDraggingInternal}
                dropTargetKey={dropTargetKey}
                setDropTargetKey={setDropTargetKey}
                onDropItems={onDropItems}
              />
            ))}
          </div>
        ) : null}
      </div>
    );
  },
);

export const FolderTreePanel: React.FC<FolderTreePanelProps> = observer(
  ({ canWrite, onCollapse, onDropItems, isDraggingInternal }) => {
    const { filesStore } = useStores();
    const [dropTargetKey, setDropTargetKey] = useState<string | null>(null);

    useEffect(() => {
      void filesStore.ensureTreeRootLoaded();
    }, [filesStore]);

    useEffect(() => {
      if (!isDraggingInternal) {
        setDropTargetKey(null);
      }
    }, [isDraggingInternal]);

    const rootFolders = filesStore.treeChildren[ROOT_KEY] ?? [];
    const rootLoading = Boolean(filesStore.treeLoading[ROOT_KEY]);
    const isRootActive = filesStore.currentFolderId === null;
    const isRootDropTarget = dropTargetKey === ROOT_KEY;

    return (
      <aside className="hidden lg:flex flex-col w-60 xl:w-64 shrink-0 rounded-[10px] border border-[var(--dmc-color-border)] bg-[var(--dmc-color-surface)] overflow-hidden self-start sticky top-4 max-h-[calc(100vh-140px)]">
        <div className="flex items-center justify-between gap-2 px-3 py-2.5 border-b border-[var(--dmc-color-border)] bg-[var(--dmc-color-surface-subtle)]">
          <span className="text-[12px] font-semibold uppercase tracking-wide text-[var(--dmc-color-text-secondary)]">
            Папки
          </span>
          <button
            type="button"
            onClick={onCollapse}
            title="Свернуть дерево папок"
            aria-label="Свернуть дерево папок"
            className="flex h-6 w-6 items-center justify-center rounded-[5px] text-[var(--dmc-color-text-secondary)] hover:text-[var(--dmc-color-text-primary)] hover:bg-[var(--dmc-color-border)]/50 transition-colors cursor-pointer"
          >
            <PanelLeftClose className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex flex-col gap-0.5 p-2 overflow-y-auto">
          <div
            onDragOver={(e) => {
              if (!canWrite || !isDraggingInternal) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
              if (dropTargetKey !== ROOT_KEY) setDropTargetKey(ROOT_KEY);
            }}
            onDragLeave={() => {
              if (dropTargetKey === ROOT_KEY) setDropTargetKey(null);
            }}
            onDrop={(e) => {
              if (!canWrite || !isDraggingInternal) return;
              e.preventDefault();
              e.stopPropagation();
              setDropTargetKey(null);
              onDropItems(null);
            }}
            onClick={() => void filesStore.navigateToFolderFromTree(null)}
            className={`flex items-center gap-2 px-2.5 h-8 rounded-[6px] text-[13px] transition-colors select-none cursor-pointer ${
              isRootDropTarget
                ? 'bg-[#2196f3]/20 text-[var(--dmc-color-text-primary)] ring-1 ring-[#2196f3]/70'
                : isRootActive
                  ? 'bg-[var(--dmc-color-focus-bg)] text-[#2196f3] font-medium'
                  : 'text-[var(--dmc-color-text-primary)] hover:bg-[var(--dmc-color-surface-subtle)]'
            }`}
          >
            <Home className="w-4 h-4 shrink-0 text-[#2196f3]" />
            <span className="truncate">Корневой каталог</span>
          </div>

          {rootLoading && rootFolders.length === 0 ? (
            <div className="flex items-center justify-center py-6 text-[var(--dmc-color-text-secondary)]">
              <Loader2 className="w-4 h-4 animate-spin" />
            </div>
          ) : rootFolders.length === 0 ? (
            <p className="px-3 py-4 text-[12px] text-[var(--dmc-color-text-secondary)]">
              Папок пока нет
            </p>
          ) : (
            <div className="flex flex-col gap-0.5 mt-0.5">
              {rootFolders.map((folder) => (
                <TreeNode
                  key={folder.id}
                  folder={folder}
                  depth={0}
                  canWrite={canWrite}
                  isDraggingInternal={isDraggingInternal}
                  dropTargetKey={dropTargetKey}
                  setDropTargetKey={setDropTargetKey}
                  onDropItems={onDropItems}
                />
              ))}
            </div>
          )}
        </div>

        {canWrite ? (
          <div className="px-3 py-2 border-t border-[var(--dmc-color-border)] bg-[var(--dmc-color-surface-subtle)] text-[11px] text-[var(--dmc-color-text-secondary)] leading-snug">
            Перетащите файл или папку сюда для переноса
          </div>
        ) : null}
      </aside>
    );
  },
);
