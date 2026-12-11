/**
 * Folding Carton 3D 预览共享类型。
 *
 * 与刀模 faceId、运动学常量分离，避免 previewModel 与 fold 树互相循环依赖。
 */
import type { FoldingCartonFaceId, FoldingCartonStyle } from '../../types';

/** 纹理/相机用的六面分桶（与单块 faceId 不同）。 */
export type FoldingCartonPreviewSurfaceId = 'front' | 'back' | 'left' | 'right' | 'top' | 'bottom';

/** 离散位姿；连续动画请用 timeline progress，而不是只依赖 mode。 */
export type FoldingCartonPreviewMode = 'flat' | 'open' | 'closed';

/** 折叠分组：决定默认叠层与动画阶段归属。 */
export type FoldingCartonFoldGroup =
  | 'body'
  | 'glue'
  | 'top-dust'
  | 'top-inner'
  | 'top-main-tuck'
  | 'bottom-dust'
  | 'bottom-inner'
  | 'bottom-main-tuck'
  | 'bottom-glue-tab';

export type FoldingCartonFoldAxis = 'x' | 'y' | 'z';

/** 子面相对父面的铰链边；`tuck` 为插舌二次折，`none` 表示无独立铰（如部分胶片）。 */
export type FoldingCartonFoldEdge = 'left' | 'right' | 'top' | 'bottom' | 'tuck' | 'none';

/**
 * 折叠树节点：只描述层级与合盖名义角。
 * 样式特有过折 / 舌尖弯 / 相位曲线见 `motion/*`。
 */
export interface FoldingCartonFoldMetadata {
  faceId: FoldingCartonFaceId;
  /** 2D 选中时联动高亮的 face（如 HT1+HT2）。 */
  linkedFaceIds: readonly FoldingCartonFaceId[];
  surfaceId: FoldingCartonPreviewSurfaceId;
  foldGroup: FoldingCartonFoldGroup;
  /** null = 根面板（通常为背板 H）。 */
  parentFaceId: FoldingCartonFaceId | null;
  hingeEdge: FoldingCartonFoldEdge;
  hingeAxis: FoldingCartonFoldAxis;
  /** 完全合上时相对父面的铰链转角（度）。 */
  closedAngleDeg: number;
  /** 渲染/折叠顺序提示；数值越大越晚折、越靠上叠。 */
  stackingOrder: number;
}

export interface FoldingCartonPreviewVertex {
  /** 场景坐标，单位 mm（渲染时再乘 model scale）。 */
  position: readonly [number, number, number];
  /** 相对整张 dieline 包围盒的 UV，与 2D 印刷对齐。 */
  uv: readonly [number, number];
}

/** 板厚侧面的四边形（外轮廓边挤出）。 */
export interface FoldingCartonPreviewEdgeFace {
  sourceEdgeIndex: number;
  vertices: readonly [
    FoldingCartonPreviewVertex,
    FoldingCartonPreviewVertex,
    FoldingCartonPreviewVertex,
    FoldingCartonPreviewVertex,
  ];
}

export interface FoldingCartonPreviewFoldState {
  progress: number;
}

/** 单块纸板在某一时刻的完整几何（外表面 + 内表面 + 侧边）。 */
export interface FoldingCartonPreviewFace {
  surfaceId: FoldingCartonPreviewSurfaceId;
  sourceFaceId: FoldingCartonFaceId;
  linkedFaceIds: readonly FoldingCartonFaceId[];
  fold: FoldingCartonFoldMetadata;
  foldState: FoldingCartonPreviewFoldState;
  visible: boolean;
  /** 印刷外表面顶点。 */
  vertices: readonly FoldingCartonPreviewVertex[];
  /** 盒内侧表面顶点（沿法向偏移 boardThickness）。 */
  innerVertices: readonly FoldingCartonPreviewVertex[];
  edgeFaces: readonly FoldingCartonPreviewEdgeFace[];
  /** 外表面法向（单位向量）。 */
  normal: readonly [number, number, number];
}

/** 一次构建的完整预览盒：所有 face + 尺寸元数据。 */
export interface FoldingCartonPreviewModel {
  faces: readonly FoldingCartonPreviewFace[];
  textureSizeMm: { width: number; height: number };
  boxSizeMm: { length: number; width: number; height: number };
  boardThicknessMm: number;
  foldingCartonStyle: FoldingCartonStyle;
}

export type FoldingCartonPreviewTriangleIndices = readonly number[];

/** Auto Lock 预胶合对角：胶片 tab 贴到侧翼 mate。 */
export interface FoldingCartonAutoLockGluePair {
  tabFaceId: 'HBR' | 'FBR';
  mateFaceId: 'FRB' | 'FLB';
}
