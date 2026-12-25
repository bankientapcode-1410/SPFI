import { MOCK_PRODUCTS } from '@/services/mockData';
import type {
  AdminProductDTO,
  ProductSummaryDTO,
} from '@/features/product-catalog/types/product.types';
import type {
  BottleneckAnalysisDTO,
  BottleneckSeverity,
  BottleneckType,
  BuildItemInput,
  ComponentAssessmentDTO,
  PCBuilderEvaluateResponse,
  UpgradeActionItemDTO,
  UpgradeActionType,
  UpgradeGoal,
  UpgradeMetricsSnapshotDTO,
  UpgradeOptionDTO,
  UpgradeOutcomeStatus,
  UpgradeSuggestionRequest,
  UpgradeSuggestionResponse,
} from '@/features/pc-builder/types/builder.types';

const ASSESSMENT_SLOT_ORDER = [
  'CPU',
  'GPU',
  'RAM',
  'MOTHERBOARD',
  'SSD_M2',
  'SSD_SATA',
  'PSU',
  'CASE',
  'CPU_COOLER',
];

const MIN_BUDGET_VND = 500_000;
const MAX_BUDGET_VND = 500_000_000;
const MIN_BENCHMARK_GAIN = 2.0;

const GOAL_LABEL: Record<UpgradeGoal, string> = {
  GAMING: 'Gaming',
  CREATOR_WORKSTATION: 'Đồ họa / Render',
  OFFICE_MULTITASK: 'Văn phòng & Đa nhiệm',
  STREAMING: 'Streaming',
};

const SLOT_LABEL: Record<string, string> = {
  CPU: 'CPU',
  GPU: 'Card đồ họa',
  MOTHERBOARD: 'Mainboard',
  RAM: 'RAM',
  SSD_M2: 'SSD NVMe',
  PSU: 'Nguồn (PSU)',
};

const formatVnd = (amount: number): string =>
  `${new Intl.NumberFormat('vi-VN').format(amount)}đ`;

const toNum = (val: unknown, fallback = 0): number => {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const parsed = Number(val.trim());
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
};

const toStr = (val: unknown): string =>
  val === null || val === undefined ? '' : String(val).trim().toUpperCase();

const toStrArray = (val: unknown): string[] => {
  if (Array.isArray(val)) return val.map((v) => String(v).trim().toUpperCase()).filter(Boolean);
  if (typeof val === 'string' && val.trim()) {
    return val
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
  }
  return [];
};

const classifyTier = (score: number): string => {
  if (score >= 90) return 'CAO CẤP';
  if (score >= 82) return 'TẦM TRUNG CAO';
  if (score >= 72) return 'PHỔ THÔNG';
  return 'CƠ BẢN';
};

const toProductSummary = (p: AdminProductDTO): ProductSummaryDTO => ({
  product_id: p.product_id,
  name: p.name,
  brand: p.brand,
  category_code: p.category.category_code,
  category_name: p.category.category_name,
  image_url: p.image_url || '',
  price: p.price,
  in_stock: p.stock_quantity > 0,
  benchmark_score: p.benchmark_score,
  key_specs: { ...(p.specs || {}) },
});

const toSnapshot = (evalRes: PCBuilderEvaluateResponse): UpgradeMetricsSnapshotDTO => ({
  balance_index: evalRes.telemetry.balance_index,
  estimated_tdp_w: evalRes.telemetry.estimated_tdp_w,
  recommended_psu_w: evalRes.telemetry.recommended_psu_w,
});

const hasPsuWarning = (evalRes: PCBuilderEvaluateResponse): boolean =>
  (evalRes.compatibility.warnings || []).some(
    (w) =>
      w.target_product?.category_code?.toUpperCase() === 'PSU' ||
      w.source_product?.category_code?.toUpperCase() === 'PSU' ||
      w.rule_name?.toLowerCase().includes('psu') ||
      w.rule_name?.toLowerCase().includes('watt')
  );

const needsPsuUpgrade = (evalRes: PCBuilderEvaluateResponse): boolean => {
  const tel = evalRes.telemetry;
  if (tel.psu_load_percent !== null && tel.psu_load_percent > 85) return true;
  if (
    tel.selected_psu_wattage_w !== null &&
    tel.recommended_psu_w > 0 &&
    tel.selected_psu_wattage_w < tel.recommended_psu_w
  ) {
    return true;
  }
  return hasPsuWarning(evalRes);
};

interface OfflineCandidateOption {
  title: string;
  slotSig: string;
  prodSig: string;
  isCombo: boolean;
  totalCost: number;
  remainingWarnings: number;
  scoreGain: number;
  rankScore: number;
  touchesPrimary: boolean;
  beforeMetrics: UpgradeMetricsSnapshotDTO;
  afterMetrics: UpgradeMetricsSnapshotDTO;
  actions: UpgradeActionItemDTO[];
  compatNotes: string[];
}

export function analyzeAndSuggestUpgradesOffline(
  request: UpgradeSuggestionRequest,
  evaluateOffline: (items: BuildItemInput[]) => PCBuilderEvaluateResponse
): UpgradeSuggestionResponse {
  const startMs = performance.now();
  const goal: UpgradeGoal = request.goal || 'GAMING';
  const budgetVnd = request.budget_vnd;
  const maxOptions = Math.max(1, Math.min(5, request.max_options ?? 3));

  if (!Number.isFinite(budgetVnd) || budgetVnd < MIN_BUDGET_VND || budgetVnd > MAX_BUDGET_VND) {
    throw new Error('Ngân sách nâng cấp phải nằm trong khoảng từ 500.000đ đến 500.000.000đ');
  }

  const productById = new Map<string, AdminProductDTO>();
  const inStockBySlot = new Map<string, AdminProductDTO[]>();
  for (const p of MOCK_PRODUCTS) {
    productById.set(p.product_id, p);
    if (p.is_active && !p.deleted_at && p.stock_quantity > 0) {
      const cat = p.category.category_code.trim().toUpperCase();
      const arr = inStockBySlot.get(cat) ?? [];
      arr.push(p);
      inStockBySlot.set(cat, arr);
    }
  }

  const currentItems = (request.current_items || []).filter((i) => i?.product_id?.trim());
  const currentEntries = currentItems
    .map((item) => ({
      item,
      product: productById.get(item.product_id),
      qty: Math.max(1, item.quantity || 1),
    }))
    .filter((e): e is { item: BuildItemInput; product: AdminProductDTO; qty: number } => Boolean(e.product));

  const currentBySlot = new Map<string, Array<{ product: AdminProductDTO; qty: number }>>();
  for (const e of currentEntries) {
    const cat = e.product.category.category_code.trim().toUpperCase();
    const list = currentBySlot.get(cat) ?? [];
    list.push({ product: e.product, qty: e.qty });
    currentBySlot.set(cat, list);
  }

  const baseEval = evaluateOffline(currentItems);

  const cpu = currentBySlot.get('CPU')?.[0]?.product;
  const gpu = currentBySlot.get('GPU')?.[0]?.product;
  const mb = currentBySlot.get('MOTHERBOARD')?.[0]?.product;
  const psu = currentBySlot.get('PSU')?.[0]?.product;
  const pcCase = currentBySlot.get('CASE')?.[0]?.product;
  const rams = currentBySlot.get('RAM') ?? [];
  const ssdM2s = currentBySlot.get('SSD_M2') ?? [];
  const ssdSatas = currentBySlot.get('SSD_SATA') ?? [];

  const cpuScore = cpu?.benchmark_score ?? 0;
  const gpuScore = gpu?.benchmark_score ?? 0;
  const totalRamGb = rams.reduce((s, e) => s + e.qty * toNum(e.product.specs?.capacity_gb, 0), 0);
  const totalRamModules = rams.reduce(
    (s, e) => s + e.qty * Math.max(1, toNum(e.product.specs?.modules_per_kit, 1)),
    0
  );
  const totalSsdGb = [...ssdM2s, ...ssdSatas].reduce(
    (s, e) => s + e.qty * toNum(e.product.specs?.capacity_gb, 0),
    0
  );

  const hasCompatibleStrongerCpu = (() => {
    if (!cpu || !mb) return true;
    const supported = toStrArray(mb.specs?.supported_sockets);
    return (inStockBySlot.get('CPU') ?? []).some(
      (c) =>
        c.product_id !== cpu.product_id &&
        (c.benchmark_score ?? 0) >= cpuScore + MIN_BENCHMARK_GAIN &&
        supported.includes(toStr(c.specs?.socket_type))
    );
  })();

  const cpuLacksIgpu = Boolean(cpu && toStr(cpu.specs?.integrated_graphics) === 'FALSE');
  const psuLow = Boolean(psu && needsPsuUpgrade(baseEval));
  const mbM2Slots = mb ? toNum(mb.specs?.m2_slots, 0) : 0;

  let bottleneckType: BottleneckType = 'BALANCED';
  let bottleneckSeverity: BottleneckSeverity = 'NONE';
  let bottleneckSlot: string | null = null;
  let bottleneckPercent = 0;
  let headline = `Cấu hình đang cân bằng tốt cho nhu cầu ${GOAL_LABEL[goal]}`;

  if (!gpu && (goal !== 'OFFICE_MULTITASK' || cpuLacksIgpu)) {
    bottleneckType = 'MISSING_GPU';
    bottleneckSeverity = 'HIGH';
    bottleneckSlot = 'GPU';
    bottleneckPercent = 45;
    headline = cpuLacksIgpu
      ? 'Thiếu Card đồ họa rời (CPU không có đồ họa tích hợp)'
      : `Thiếu Card đồ họa rời cho mục tiêu ${GOAL_LABEL[goal]}`;
  } else if (psuLow) {
    bottleneckType = 'PSU_HEADROOM_LOW';
    bottleneckSeverity = 'HIGH';
    bottleneckSlot = 'PSU';
    const effLoad = baseEval.telemetry.psu_load_percent ?? 90;
    bottleneckPercent = Math.min(50, Math.max(15, Math.round(Math.max(0, effLoad - 75) * 1.5)));
    headline = 'Nguồn điện (PSU) đang sát hoặc vượt ngưỡng tải an toàn';
  } else if (cpu && gpu && cpuScore > 0 && gpuScore > 0) {
    const cpuMinusGpu = cpuScore - gpuScore;
    const gpuMinusCpu = gpuScore - cpuScore;
    if (cpuMinusGpu >= 6 || (goal === 'GAMING' && gpuScore < 82 && gpuScore <= cpuScore)) {
      bottleneckType = 'GPU_BOUND';
      bottleneckSeverity = cpuMinusGpu >= 12 ? 'HIGH' : 'MEDIUM';
      bottleneckSlot = 'GPU';
      bottleneckPercent = Math.min(60, Math.max(10, Math.round(Math.abs(cpuMinusGpu) * 2.2)));
      headline = 'Phát hiện điểm nghẽn đồ họa (GPU Bound)';
    } else if (
      gpuMinusCpu >= 6 ||
      (goal === 'CREATOR_WORKSTATION' && cpuScore < 84 && cpuScore < gpuScore)
    ) {
      bottleneckType = 'CPU_BOUND';
      bottleneckSeverity = gpuMinusCpu >= 12 ? 'HIGH' : 'MEDIUM';
      bottleneckSlot = 'CPU';
      bottleneckPercent = Math.min(60, Math.max(10, Math.round(Math.abs(gpuMinusCpu) * 2.2)));
      headline = 'Phát hiện điểm nghẽn vi xử lý (CPU Bound)';
    }
  }

  if (bottleneckType === 'BALANCED' && rams.length > 0) {
    const heavyGoal = goal === 'CREATOR_WORKSTATION' || goal === 'STREAMING';
    if (totalRamGb > 0 && totalRamGb < 16) {
      bottleneckType = 'RAM_LIMITED';
      bottleneckSeverity = 'HIGH';
      bottleneckSlot = 'RAM';
      bottleneckPercent = 30;
      headline = `Dung lượng RAM thấp (${totalRamGb}GB), dễ nghẽn đa nhiệm`;
    } else if (heavyGoal && totalRamGb > 0 && totalRamGb < 32) {
      bottleneckType = 'RAM_LIMITED';
      bottleneckSeverity = 'MEDIUM';
      bottleneckSlot = 'RAM';
      bottleneckPercent = 20;
      headline = `Nên nâng cấp RAM lên 32GB cho mục tiêu ${GOAL_LABEL[goal]}`;
    }
  }

  if (bottleneckType === 'BALANCED') {
    const noSsd = ssdM2s.length === 0 && ssdSatas.length === 0;
    if (noSsd || (totalSsdGb > 0 && totalSsdGb < 500)) {
      bottleneckType = 'STORAGE_LIMITED';
      bottleneckSeverity = 'MEDIUM';
      bottleneckSlot = 'SSD_M2';
      bottleneckPercent = 20;
      headline = noSsd
        ? 'Cấu hình chưa có ổ cứng SSD tốc độ cao'
        : `Dung lượng SSD hiện tại (${totalSsdGb}GB) sắp chật`;
    } else if (ssdM2s.length === 0 && ssdSatas.length > 0 && mbM2Slots >= 1) {
      bottleneckType = 'STORAGE_LIMITED';
      bottleneckSeverity = 'LOW';
      bottleneckSlot = 'SSD_M2';
      bottleneckPercent = 20;
      headline = 'Mainboard còn khe M.2 NVMe trống để tăng tốc độ đọc/ghi';
    }
  }

  if (bottleneckType === 'BALANCED' && cpu && gpu && cpuScore > 0 && gpuScore > 0) {
    bottleneckPercent = Math.min(12, Math.round(Math.abs(cpuScore - gpuScore)));
  }

  let upgradePotential = 50;
  if (mb) {
    if (toStrArray(mb.specs?.supported_memory_types).includes('DDR5')) upgradePotential += 15;
    if (toNum(mb.specs?.max_pcie_gen, 0) >= 4) upgradePotential += 10;
    const ramSlots = toNum(mb.specs?.ram_slots, 0);
    if (ramSlots >= 4 || (ramSlots > 0 && totalRamModules < ramSlots)) upgradePotential += 8;
    if (toNum(mb.specs?.m2_slots, 0) >= 2) upgradePotential += 7;
  }
  if (psu && baseEval.telemetry.psu_load_percent !== null && baseEval.telemetry.psu_load_percent <= 75) {
    upgradePotential += 10;
  }
  if (pcCase && toNum(pcCase.specs?.max_gpu_length_mm, 0) >= 320) upgradePotential += 10;
  if (mb && cpu && !hasCompatibleStrongerCpu) upgradePotential -= 20;
  upgradePotential = Math.max(0, Math.min(100, upgradePotential));

  const componentAssessments: ComponentAssessmentDTO[] = [];
  for (const slot of ASSESSMENT_SLOT_ORDER) {
    const entry = currentBySlot.get(slot)?.[0];
    if (!entry) continue;
    const score = entry.product.benchmark_score ?? 0;
    const isBn = slot === bottleneckSlot;
    componentAssessments.push({
      slot_code: slot,
      product_id: entry.product.product_id,
      product_name: entry.product.name,
      benchmark_score: score,
      tier_label: classifyTier(score),
      is_bottleneck: isBn,
      note: isBn
        ? 'Cần ưu tiên nâng cấp linh kiện này để tối ưu hiệu năng'
        : 'Đáp ứng tốt cấu hình hiện tại',
    });
  }

  const analysis: BottleneckAnalysisDTO = {
    bottleneck_type: bottleneckType,
    bottleneck_severity: bottleneckSeverity,
    bottleneck_slot: bottleneckSlot,
    bottleneck_percent: bottleneckPercent,
    balance_index: baseEval.telemetry.balance_index,
    balance_label: baseEval.telemetry.balance_label,
    estimated_tdp_w: baseEval.telemetry.estimated_tdp_w,
    recommended_psu_w: baseEval.telemetry.recommended_psu_w,
    selected_psu_wattage_w: baseEval.telemetry.selected_psu_wattage_w,
    psu_load_percent: baseEval.telemetry.psu_load_percent,
    upgrade_potential_score: upgradePotential,
    platform_aging: Boolean(!hasCompatibleStrongerCpu && mb && cpu && cpuScore < 90),
    headline,
    component_assessments: componentAssessments,
  };

  const targetSlots = Array.from(
    new Set(
      [
        bottleneckSlot,
        ...(goal === 'GAMING'
          ? ['GPU', 'CPU', 'RAM', 'SSD_M2', 'PSU']
          : goal === 'CREATOR_WORKSTATION' || goal === 'STREAMING'
            ? ['CPU', 'RAM', 'GPU', 'SSD_M2', 'PSU']
            : ['RAM', 'SSD_M2', 'CPU', 'GPU']),
      ].filter((s): s is string => Boolean(s))
    )
  );

  const beforeMetrics = toSnapshot(baseEval);
  const allValid: OfflineCandidateOption[] = [];
  let foundSingleForPrimary = false;
  let encounteredPlatformBarrier = false;

  const buildHypothetical = (actions: UpgradeActionItemDTO[]): BuildItemInput[] => {
    const map = new Map<string, BuildItemInput>();
    for (const item of currentItems) {
      map.set(item.product_id, { ...item });
    }
    for (const a of actions) {
      if (a.action_type === 'REPLACE' && a.current_product_id) {
        map.delete(a.current_product_id);
      }
      map.set(a.recommended_product.product_id, {
        product_id: a.recommended_product.product_id,
        quantity: a.quantity,
        slot_code: a.slot_code,
      });
    }
    return Array.from(map.values());
  };

  const findCheapestPsu = (reqW: number): AdminProductDTO | undefined =>
    (inStockBySlot.get('PSU') ?? [])
      .filter((p) => !psu || p.product_id !== psu.product_id)
      .filter((p) => toNum(p.specs?.rated_wattage_w, 0) >= Math.max(500, reqW))
      .sort((a, b) => a.price - b.price)[0];

  const pushCandidate = (
    slot: string,
    actions: UpgradeActionItemDTO[],
    isCombo: boolean,
    simEval: PCBuilderEvaluateResponse,
    touchesPrimary: boolean,
    notes: string[]
  ) => {
    const totalCost = actions.reduce(
      (s, a) => s + a.recommended_product.price * a.quantity,
      0
    );
    const remainingWarnings = simEval.compatibility.warnings.length;
    const afterMetrics = toSnapshot(simEval);
    const beforeBal = beforeMetrics.balance_index ?? 0;
    const afterBal = afterMetrics.balance_index ?? beforeBal;
    const primaryAction = actions.find((a) => a.slot_code === slot);
    const oldEnt = primaryAction?.current_product_id
      ? productById.get(primaryAction.current_product_id)
      : undefined;
    const scoreGain = primaryAction
      ? oldEnt
        ? Math.max(0, primaryAction.recommended_product.benchmark_score - (oldEnt.benchmark_score ?? 0))
        : 10
      : 0;
    const rankScore =
      (touchesPrimary ? 100 : 25) +
      (afterBal - beforeBal) * 1.5 +
      scoreGain * 3 +
      (remainingWarnings === 0 ? 15 : -10) -
      (isCombo ? 3 : 0) -
      totalCost / 10_000_000;

    const slotsText = Array.from(new Set(actions.map((a) => SLOT_LABEL[a.slot_code] || a.slot_code))).join(' + ');
    allValid.push({
      title: `${isCombo ? 'Combo nâng cấp ' : 'Nâng cấp '}${slotsText}`,
      slotSig: actions.map((a) => a.slot_code).sort().join('+'),
      prodSig: actions.map((a) => a.recommended_product.product_id).sort().join('+'),
      isCombo,
      totalCost,
      remainingWarnings,
      scoreGain: Math.round(scoreGain * 10) / 10,
      rankScore,
      touchesPrimary,
      beforeMetrics,
      afterMetrics,
      actions,
      compatNotes: notes,
    });
  };

  for (const slot of targetSlots) {
    const existing = currentBySlot.get(slot) ?? [];
    const cur = existing[0]?.product;
    const curScore = cur?.benchmark_score ?? 0;
    const curPsuW = cur ? toNum(cur.specs?.rated_wattage_w, 0) : 0;
    const curRamGb = slot === 'RAM' ? totalRamGb : 0;
    const curSsdGb = slot === 'SSD_M2' ? totalSsdGb : 0;
    const existingIds = new Set(existing.map((e) => e.product.product_id));
    const touchesPrimary = slot === bottleneckSlot;

    const candidates = (inStockBySlot.get(slot) ?? [])
      .filter((p) => !existingIds.has(p.product_id))
      .filter((p) => {
        if (!cur) return true;
        if (slot === 'PSU') {
          return toNum(p.specs?.rated_wattage_w, 0) >= Math.max(curPsuW + 100, baseEval.telemetry.recommended_psu_w);
        }
        if (slot === 'RAM') {
          return toNum(p.specs?.capacity_gb, 0) > curRamGb || (p.benchmark_score ?? 0) >= curScore + 4;
        }
        if (slot === 'SSD_M2') {
          return toNum(p.specs?.capacity_gb, 0) > curSsdGb || (p.benchmark_score ?? 0) >= curScore + 4;
        }
        return (p.benchmark_score ?? 0) >= curScore + MIN_BENCHMARK_GAIN;
      })
      .sort((a, b) => a.price - b.price);

    for (const cand of candidates) {
      const actionType: UpgradeActionType = cur ? 'REPLACE' : 'ADD';
      const baseActions: UpgradeActionItemDTO[] = [
        {
          action_type: actionType,
          slot_code: slot,
          current_product_id: cur?.product_id ?? null,
          current_product_name: cur?.name ?? null,
          recommended_product: toProductSummary(cand),
          quantity: 1,
          reason_tag: touchesPrimary
            ? 'Giải quyết điểm nghẽn chính'
            : `${actionType === 'ADD' ? 'Bổ sung' : 'Nâng cấp'} ${SLOT_LABEL[slot] || slot}`,
        },
      ];
      const simEval = evaluateOffline(buildHypothetical(baseActions));
      const errors = simEval.compatibility.errors || [];
      if (errors.length === 0) {
        if (!needsPsuUpgrade(simEval)) {
          if (touchesPrimary) foundSingleForPrimary = true;
          pushCandidate(slot, baseActions, false, simEval, touchesPrimary, [
            'Rule Engine xác nhận 0 lỗi xung đột phần cứng',
          ]);
        } else {
          const pairedPsu = findCheapestPsu(simEval.telemetry.recommended_psu_w);
          if (pairedPsu) {
            const comboActions: UpgradeActionItemDTO[] = [
              ...baseActions,
              {
                action_type: psu ? 'REPLACE' : 'ADD',
                slot_code: 'PSU',
                current_product_id: psu?.product_id ?? null,
                current_product_name: psu?.name ?? null,
                recommended_product: toProductSummary(pairedPsu),
                quantity: 1,
                reason_tag: `Đồng bộ nguồn ${toNum(pairedPsu.specs?.rated_wattage_w, 0)}W đủ tải`,
              },
            ];
            const comboEval = evaluateOffline(buildHypothetical(comboActions));
            if (comboEval.compatibility.errors.length === 0 && !needsPsuUpgrade(comboEval)) {
              if (touchesPrimary) foundSingleForPrimary = true;
              pushCandidate(slot, comboActions, true, comboEval, touchesPrimary, [
                'Rule Engine xác nhận 0 lỗi xung đột phần cứng',
                'Đã tự động ghép kèm PSU đủ tải để đảm bảo ổn định',
              ]);
            }
          }
        }
      } else if (slot === 'CPU' && touchesPrimary) {
        encounteredPlatformBarrier = true;
        const cpuSocket = toStr(cand.specs?.socket_type);
        const compatibleMb = (inStockBySlot.get('MOTHERBOARD') ?? [])
          .filter((m) => (!mb || m.product_id !== mb.product_id) && toStrArray(m.specs?.supported_sockets).includes(cpuSocket))
          .sort((a, b) => a.price - b.price)[0];
        if (compatibleMb) {
          const comboActions: UpgradeActionItemDTO[] = [
            ...baseActions,
            {
              action_type: mb ? 'REPLACE' : 'ADD',
              slot_code: 'MOTHERBOARD',
              current_product_id: mb?.product_id ?? null,
              current_product_name: mb?.name ?? null,
              recommended_product: toProductSummary(compatibleMb),
              quantity: 1,
              reason_tag: `Đổi Mainboard hỗ trợ socket ${cpuSocket}`,
            },
          ];
          const curRam = rams[0]?.product;
          const curRamType = curRam ? toStr(curRam.specs?.memory_type) : '';
          const mbMemTypes = toStrArray(compatibleMb.specs?.supported_memory_types);
          if (curRamType && !mbMemTypes.includes(curRamType)) {
            const pairedRam = (inStockBySlot.get('RAM') ?? [])
              .filter(
                (r) =>
                  mbMemTypes.includes(toStr(r.specs?.memory_type)) &&
                  toNum(r.specs?.capacity_gb, 0) >= Math.max(16, totalRamGb)
              )
              .sort((a, b) => a.price - b.price)[0];
            if (pairedRam) {
              comboActions.push({
                action_type: 'REPLACE',
                slot_code: 'RAM',
                current_product_id: curRam.product_id,
                current_product_name: curRam.name,
                recommended_product: toProductSummary(pairedRam),
                quantity: 1,
                reason_tag: `Đồng bộ RAM chuẩn ${toStr(pairedRam.specs?.memory_type)}`,
              });
            }
          }
          const comboEval = evaluateOffline(buildHypothetical(comboActions));
          if (comboEval.compatibility.errors.length === 0) {
            pushCandidate(slot, comboActions, true, comboEval, touchesPrimary, [
              'Rule Engine xác nhận 0 lỗi xung đột phần cứng',
              'Đã đồng bộ Mainboard (và RAM nếu cần) với CPU mới',
            ]);
          }
        }
      }
    }
  }

  const withinBudget = allValid
    .filter((o) => o.totalCost <= budgetVnd)
    .sort((a, b) => b.rankScore - a.rankScore || a.totalCost - b.totalCost);

  const chosen: OfflineCandidateOption[] = [];
  const seen = new Set<string>();
  for (const opt of withinBudget) {
    if (chosen.length >= maxOptions) break;
    if (seen.has(opt.prodSig)) continue;
    chosen.push(opt);
    seen.add(opt.prodSig);
  }

  const cheapestAll = allValid.reduce<number | null>(
    (min, o) => (min === null || o.totalCost < min ? o.totalCost : min),
    null
  );
  const cheapestPrimary = allValid
    .filter((o) => o.touchesPrimary)
    .reduce<number | null>((min, o) => (min === null || o.totalCost < min ? o.totalCost : min), null);

  let outcomeStatus: UpgradeOutcomeStatus = 'ALREADY_BALANCED';
  let minBudget: number | null = null;
  let addNeeded: number | null = null;

  if (chosen.length > 0) {
    outcomeStatus = 'UPGRADE_AVAILABLE';
  } else if (bottleneckType === 'BALANCED' && allValid.length === 0) {
    outcomeStatus = 'ALREADY_BALANCED';
  } else if (
    (bottleneckType === 'CPU_BOUND' || bottleneckType === 'GPU_BOUND' || bottleneckType === 'MISSING_GPU') &&
    !foundSingleForPrimary &&
    (encounteredPlatformBarrier || !hasCompatibleStrongerCpu)
  ) {
    outcomeStatus = 'PLATFORM_END_OF_LIFE';
    const ref = cheapestPrimary ?? cheapestAll;
    if (ref !== null && ref > budgetVnd) {
      minBudget = ref;
      addNeeded = ref - budgetVnd;
    }
  } else if (cheapestAll !== null && cheapestAll > budgetVnd) {
    outcomeStatus = 'BUDGET_TOO_LOW';
    minBudget = cheapestPrimary ?? cheapestAll;
    addNeeded = minBudget - budgetVnd;
  }

  const options: UpgradeOptionDTO[] = chosen.map((opt, idx) => {
    const rank = idx + 1;
    return {
      option_id: `OPT-${rank}`,
      priority_rank: rank,
      title: opt.title,
      badge:
        rank === 1
          ? opt.touchesPrimary
            ? 'ƯU TIÊN #1 · GIẢI QUYẾT NGHẼN'
            : 'ƯU TIÊN #1 · KHUYẾN NGHỊ'
          : opt.isCombo
            ? `ƯU TIÊN #${rank} · COMBO ĐỒNG BỘ`
            : `ƯU TIÊN #${rank} · TỐI ƯU NGÂN SÁCH`,
      is_combo: opt.isCombo,
      total_upgrade_cost_vnd: opt.totalCost,
      remaining_budget_vnd: Math.max(0, budgetVnd - opt.totalCost),
      rule_engine_verified: true,
      remaining_warnings_count: opt.remainingWarnings,
      score_gain: opt.scoreGain,
      before_metrics: opt.beforeMetrics,
      after_metrics: opt.afterMetrics,
      actions: opt.actions,
      compatibility_notes: opt.compatNotes,
      ai_explanation: `${opt.actions.map((a) => a.reason_tag).join(', ')}.${
        opt.beforeMetrics.balance_index !== null && opt.afterMetrics.balance_index !== null
          ? ` Chỉ số cân bằng chuyển từ ${opt.beforeMetrics.balance_index} lên ${opt.afterMetrics.balance_index}/100.`
          : ''
      }`,
    };
  });

  const aiSummary =
    outcomeStatus === 'UPGRADE_AVAILABLE'
      ? `${headline} (mức ước tính ${bottleneckPercent}%). Với ngân sách ${formatVnd(budgetVnd)} cho nhu cầu ${GOAL_LABEL[goal]}, hệ thống đã kiểm chứng ${options.length} phương án tương thích.`
      : outcomeStatus === 'BUDGET_TOO_LOW'
        ? `${headline}. Ngân sách ${formatVnd(budgetVnd)} hiện chưa đủ để nâng cấp an toàn và tạo khác biệt rõ rệt.`
        : outcomeStatus === 'PLATFORM_END_OF_LIFE'
          ? `${headline}. Nền tảng hiện tại không còn linh kiện nâng cấp lẻ tương thích phù hợp trong kho.`
          : `Cấu hình hiện tại đang cân bằng tốt cho nhu cầu ${GOAL_LABEL[goal]}.`;

  const aiGuidance =
    outcomeStatus === 'BUDGET_TOO_LOW' && minBudget !== null
      ? `Hãy tích lũy thêm để đạt mức tối thiểu khoảng ${formatVnd(minBudget)}.`
      : outcomeStatus === 'PLATFORM_END_OF_LIFE'
        ? 'Bạn nên cân nhắc chuyển sang nền tảng mới hoặc xây dựng dàn PC mới hoàn toàn.'
        : outcomeStatus === 'ALREADY_BALANCED'
          ? 'Chưa cần nâng cấp gấp các linh kiện cốt lõi.'
          : 'Ưu tiên phương án #1 để tháo gỡ điểm nghẽn chính.';

  return {
    outcome_status: outcomeStatus,
    budget_vnd: budgetVnd,
    goal,
    analysis,
    options,
    minimum_recommended_budget_vnd: minBudget,
    additional_budget_needed_vnd: addNeeded,
    ai_summary: aiSummary,
    ai_guidance: aiGuidance,
    ai_fallback: true,
    evaluation_time_ms: Math.round((performance.now() - startMs) * 100) / 100,
  };
}
