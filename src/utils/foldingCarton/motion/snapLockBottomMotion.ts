/**
 * Snap Lock 底部运动调参表。
 *
 * 三层独立（调观感时勿混为一谈）：
 *   1) SNAP_LOCK_BOTTOM_MOTION — 整面绕底铰过折（peak > 90°，settle 回 90°）
 *   2) SNAP_LOCK_TONGUE_FLEX   — 舌尖局部弯（整面 hinge 之后叠加）
 *   3) SNAP_LOCK_RECEIVER_INSET_CLEARANCE_MM — 落位时 HB 内收防 z-fighting
 *
 * 执行逻辑仍在 foldingCartonPreviewModel（resolve/apply*SnapLock*）。
 */

/** 可做舌尖局部弯曲的 Snap 底面（不含 HB 槽板）。 */
export type SnapLockTongueFaceId = 'FRB' | 'FB' | 'FLB';

/**
 * Snap 主舌（FB）轮廓沿深度方向的细分段数。
 * 舌尖 bend 的 shoulder 行依赖此值，改动需与 resolveSnapLockTongueFlexZone 一致。
 */
export const SNAP_LOCK_MAIN_TONGUE_CURVE_SEGMENTS = 8;

/**
 * Snap 整面铰链运动（step5 内进度 0→1）。
 * peak 角 > 90° 为过折，settle 阶段回到 90° 水平落位。
 */
export const SNAP_LOCK_BOTTOM_MOTION = {
  /** HB 接收槽过折峰值（度）。 */
  receiverPeakAngleDeg: 100,
  /** FRB/FLB 侧翼过折峰值（度）。 */
  wingPeakAngleDeg: 104,
  /** FB 主舌整面过折峰值（度）。 */
  mainPeakAngleDeg: 106,
  /** 侧翼插入完成（step5 局部进度）。 */
  wingInsertionEnd: 0.4,
  /** 主舌开始插入。 */
  mainInsertionStart: 0.4,
  /** 主舌插入完成。 */
  mainInsertionEnd: 0.82,
  /** 开始向 90° 回落 + receiver 内收。 */
  settleStart: 0.82,
} as const;

/** HB 内收时相对板厚的额外间隙，减轻 z-fighting。 */
export const SNAP_LOCK_RECEIVER_INSET_CLEARANCE_MM = 0.001;

export type SnapLockTongueFlexConfig = {
  /** step5 局部进度：开始 tip 弯。 */
  startProgress: number;
  /** step5 局部进度：tip 弯达到 peak。 */
  peakProgress: number;
  /** 插入过程中最大 tip 弯（度）；0 = 不做 tip 弯。 */
  peakAngleDeg: number;
  /** 落位后保留的 tip 弯（度）。 */
  settledAngleDeg: number;
};

/**
 * 舌尖局部弯曲（在整面 hinge 之后叠加）。
 * peak/settled = 0 表示该面只靠整面折入。
 */
export const SNAP_LOCK_TONGUE_FLEX: Readonly<
  Record<SnapLockTongueFaceId, SnapLockTongueFlexConfig>
> = {
  // 侧翼：不需要额外 tip 弯。
  FRB: {
    startProgress: 0.12,
    peakProgress: SNAP_LOCK_BOTTOM_MOTION.wingInsertionEnd,
    peakAngleDeg: 0,
    settledAngleDeg: 0,
  },
  FLB: {
    startProgress: 0.12,
    peakProgress: SNAP_LOCK_BOTTOM_MOTION.wingInsertionEnd,
    peakAngleDeg: 0,
    settledAngleDeg: 0,
  },
  // 主舌（预览中蓝色）：轻度 tip 弯，便于入槽观感。
  FB: {
    startProgress: SNAP_LOCK_BOTTOM_MOTION.mainInsertionStart,
    peakProgress: SNAP_LOCK_BOTTOM_MOTION.mainInsertionEnd,
    peakAngleDeg: 28,
    settledAngleDeg: 20,
  },
};
