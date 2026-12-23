import { create } from 'zustand';
import { personalizationService } from '@/services/personalizationService';
import { useAuthStore } from './useAuthStore';

interface PersonalizationState {
  bookmarkedIds: Set<string>;
  isHydrated: boolean;
  isHydrating: boolean;
  hydrateBookmarks: () => Promise<void>;
  isBookmarked: (productId: string) => boolean;
  toggleBookmark: (productId: string) => Promise<boolean>;
  reset: () => void;
}

export const usePersonalizationStore = create<PersonalizationState>(
  (set, get) => ({
    bookmarkedIds: new Set<string>(),
    isHydrated: false,
    isHydrating: false,

    hydrateBookmarks: async () => {
      if (!useAuthStore.getState().isAuthenticated) {
        return;
      }
      if (get().isHydrating) {
        return;
      }
      set({ isHydrating: true });
      try {
        const res = await personalizationService.getBookmarkIds();
        if (res.success && Array.isArray(res.data)) {
          set({
            bookmarkedIds: new Set(res.data),
            isHydrated: true,
          });
        }
      } catch {
        // Keep silent on transient errors
      } finally {
        set({ isHydrating: false });
      }
    },

    isBookmarked: (productId: string) => get().bookmarkedIds.has(productId),

    toggleBookmark: async (productId: string) => {
      if (!useAuthStore.getState().isAuthenticated) {
        return false;
      }
      const prevSet = new Set(get().bookmarkedIds);
      const wasSaved = prevSet.has(productId);
      const nextSet = new Set(prevSet);
      if (wasSaved) {
        nextSet.delete(productId);
      } else {
        nextSet.add(productId);
      }
      set({ bookmarkedIds: nextSet });

      try {
        if (wasSaved) {
          await personalizationService.removeBookmark(productId);
        } else {
          await personalizationService.addBookmark(productId);
        }
        return !wasSaved;
      } catch (err) {
        set({ bookmarkedIds: prevSet });
        throw err;
      }
    },

    reset: () => {
      set({
        bookmarkedIds: new Set<string>(),
        isHydrated: false,
        isHydrating: false,
      });
    },
  })
);
