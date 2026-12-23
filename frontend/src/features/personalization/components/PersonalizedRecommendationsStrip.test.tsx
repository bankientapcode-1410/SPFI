import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { PersonalizedRecommendationsStrip } from './PersonalizedRecommendationsStrip';
import { useAuthStore } from '@/stores/useAuthStore';
import { personalizationService } from '@/services/personalizationService';

describe('TC-UC9-30: PersonalizedRecommendationsStrip Guest Zero-401 vs Member', () => {
  beforeEach(() => {
    localStorage.clear();
    useAuthStore.getState().clearSession();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders nothing and makes 0 API calls when user is a Guest', () => {
    const spy = vi.spyOn(personalizationService, 'getRecommendations');

    const { container } = render(
      <MemoryRouter>
        <PersonalizedRecommendationsStrip />
      </MemoryRouter>
    );

    expect(container.firstChild).toBeNull();
    expect(spy).not.toHaveBeenCalled();
  });

  it('fetches and renders recommendations with reason badges for authenticated Member', async () => {
    useAuthStore.getState().setSession(
      {
        access_token: 'tok-1',
        refresh_token: 'ref-1',
        token_type: 'Bearer',
        expires_in: 3600,
        redirect_to: '/',
        user: {
          user_id: 'u-1',
          name: 'Member',
          email: 'member@smartpc.vn',
          role: 'USER',
          auth_provider: 'LOCAL',
          is_active: true,
        },
      },
      true
    );

    vi.spyOn(personalizationService, 'getRecommendations').mockResolvedValue({
      success: true,
      status_code: 200,
      message: 'OK',
      data: {
        is_personalized: true,
        signal_counts: { purchased: 1, bookmarked: 2, watched: 3 },
        items: [
          {
            product: {
              product_id: 'p-mb-1',
              name: 'MSI MAG B760M Mortar WiFi II',
              brand: 'MSI',
              category_code: 'MOTHERBOARD',
              category_name: 'Mainboard',
              image_url: '/mb.png',
              price: 4690000,
              in_stock: true,
              benchmark_score: 0,
              key_specs: {},
            },
            score: 0.87,
            reason_source: 'COMPATIBLE_UPGRADE',
            reason_text: 'Tương thích LGA1700 với linh kiện bạn đã mua',
          },
        ],
      },
    });

    render(
      <MemoryRouter>
        <PersonalizedRecommendationsStrip />
      </MemoryRouter>
    );

    const strip = await screen.findByTestId('personalized-recommendations-strip');
    expect(strip).toHaveTextContent('Gợi ý dành riêng cho bạn');
    expect(strip).toHaveTextContent('MSI MAG B760M Mortar WiFi II');
    expect(strip).toHaveTextContent('Tương thích LGA1700');
    await waitFor(() => {
      expect(screen.getByRole('link', { name: /Xem tất cả gợi ý/i })).toHaveAttribute(
        'href',
        '/account?tab=for-you'
      );
    });
  });
});
