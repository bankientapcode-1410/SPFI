import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export const SEARCH_MODE_STORAGE_KEY = 'smartpc_search_mode';

export type SearchMode = 'ai' | 'keyword';

interface SearchModeState {
  mode: SearchMode;
  setMode: (mode: SearchMode) => void;
}

/** Chế độ khách chọn gần nhất. Giao diện dùng qua `useSearchMode`, không đọc thẳng store này. */
export const useSearchModeStore = create<SearchModeState>()(
  persist(
    (set) => ({
      mode: 'ai',
      setMode: (mode) => set({ mode }),
    }),
    {
      name: SEARCH_MODE_STORAGE_KEY,
      storage: createJSONStorage(() => localStorage),
      merge: (persisted, current) => ({
        ...current,
        mode: (persisted as Partial<SearchModeState> | undefined)?.mode === 'keyword' ? 'keyword' : 'ai',
      }),
    }
  )
);
