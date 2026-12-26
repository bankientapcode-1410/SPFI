import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ALL_SLOT_CONFIG_MAP } from '@/features/pc-builder/constants/slotConfig';
import type { SelectedSlotItem } from '@/features/pc-builder/types/builder.types';
import { BuilderSlotRow } from './BuilderSlotRow';

const cpuItem: SelectedSlotItem = {
  product: {
    product_id: 'cpu-1',
    name: 'Intel Core i5-14400F',
    brand: 'INTEL',
    category_code: 'CPU',
    category_name: 'CPU',
    image_url: '',
    price: 5_000_000,
    in_stock: true,
    benchmark_score: 80,
    key_specs: {},
  },
  quantity: 1,
};

describe('BuilderSlotRow unchecked state (TC-UC2-67)', () => {
  afterEach(() => {
    cleanup();
  });

  it('hiện Chưa kiểm tra khi isEvaluated=false hoặc diagnostic.status=EMPTY', () => {
    const { rerender } = render(
      <MemoryRouter>
        <BuilderSlotRow
          config={ALL_SLOT_CONFIG_MAP.CPU}
          items={[cpuItem]}
          isEvaluated={false}
          onOpenPicker={vi.fn()}
          onRemoveItem={vi.fn()}
          onUpdateQuantity={vi.fn()}
        />
      </MemoryRouter>
    );

    expect(screen.getByText('Chưa kiểm tra')).toBeInTheDocument();
    expect(screen.queryByText('Tương thích')).not.toBeInTheDocument();

    rerender(
      <MemoryRouter>
        <BuilderSlotRow
          config={ALL_SLOT_CONFIG_MAP.CPU}
          items={[cpuItem]}
          isEvaluated={true}
          diagnostic={{
            status: 'EMPTY',
            error_count: 0,
            warning_count: 0,
            info_count: 0,
            violation_rule_ids: [],
          }}
          onOpenPicker={vi.fn()}
          onRemoveItem={vi.fn()}
          onUpdateQuantity={vi.fn()}
        />
      </MemoryRouter>
    );

    expect(screen.getByText('Chưa kiểm tra')).toBeInTheDocument();
    expect(screen.queryByText('Tương thích')).not.toBeInTheDocument();
  });
});
