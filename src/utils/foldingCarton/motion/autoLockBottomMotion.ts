/** Auto Bottom: pre-fold/glue flat, erect the glued tube and base together, close the top. */
/** Phase boundaries relative to the body/bottom portion of the timeline. */
export const AUTO_LOCK_OPEN_PHASE = {
  preFoldEnd: 0.2,
  flatTubeEnd: 0.45,
  erectionEnd: 1,
  lockStart: 0.85,
} as const;

/** 两组胶装底叠层之间的渲染间隙（mm）。 */
export const AUTO_LOCK_BOTTOM_RENDER_CLEARANCE_MM = 0.001;

/**
 * HB/FB 共享的咬合角顶点下标（依赖 Auto Lock 轮廓顶点顺序）。
 * 刀模改点序时需同步校验 clasp 逻辑。
 */
export const AUTO_LOCK_MAIN_TONGUE_ANCHOR_VERTEX_INDEX = 5;

/** 主底自由边小耳朵向内卷的角度（度）。 */
export const AUTO_LOCK_MAIN_EAR_INWARD_ANGLE_DEG = 16;

/** FB 耳比 HB 多折一点，形成上下咬合层。 */
export const AUTO_LOCK_MAIN_EAR_UNDERBITE_EXTRA_DEG = 8;

/** 侧翼未粘接的 free tip 轻卷，胶接区保持贴合。 */
export const AUTO_LOCK_SIDE_MATE_TIP_INWARD_ANGLE_DEG = 16;
