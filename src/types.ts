export type SizeUnit = 'inch' | 'mm';
export type ProductType =
  | 'Stand-up Pouch'
  | 'Flat Bottom Pouch'
  | 'Flat Pouch'
  | 'Stick Pack'
  | 'Folding Carton'
  | 'Mailerbox'
  | 'Shopping Bag'
  | 'Rollstock';
export type SealType = 'uBottom' | 'kBottom' | 'plowBottom';
export type PouchPanelId = 'front' | 'back' | 'gusset' | 'bottom' | 'leftGusset' | 'rightGusset';
export type PouchPrinting = 'three_side' | 'five_side';
export type FoldingCartonStyle = 'double_tuck' | 'auto_lock' | 'snap_lock';
export type RollstockFormat = 'flat-pouch' | 'stick-pack' | 'pillow-pouch';
export type EyeMarkPosition = 'left' | 'right' | 'both';
export type FilmFeedDirection = 'top-to-bottom' | 'bottom-to-top';
export type PouchAnimationMode = 'flat' | 'inflated' | 'opened';
export type ValveSide = 'front' | 'back';

export type AddOnType =
  | 'standard_zipper'
  | 'pocket_zipper'
  | 'powder_proof_zipper'
  | 'tear_notch'
  | 'round_hang_hole'
  | 'euro_hang_hole'
  | 'valve';

export type ProductAddOnConfigs = {
  zipper: { y: number; gussetTopY?: number; side?: ValveSide };
  tearNotch: { x?: number; y: number; side?: ValveSide; bothEnds?: boolean };
  roundHangHole: { x?: number; y: number; diameter: number };
  euroHangHole: { x?: number; y: number; width: number; totalHeight: number; baseHeight: number };
  valve: { x?: number; y: number; diameter: number; side?: ValveSide };
};

/** Legacy axis names expected by the shared dieline geometry. All values are in mm. */
export type ProductConfig = {
  type: Exclude<ProductType, 'Rollstock'>;
  width: number;
  height: number;
  bottomGusset: number;
  boardThicknessMm?: number;
  sealType: SealType;
  pouchPrinting?: PouchPrinting;
  foldingCartonStyle?: FoldingCartonStyle;
  sealMarginMm: number;
  stickPackSealedEnd: 'top' | 'bottom';
  stickPackEndSealMm: 8 | 10;
  rollstockFormat?: RollstockFormat;
  eyeMarkPosition?: EyeMarkPosition;
  filmFeedDirection?: FilmFeedDirection;
  addOns: AddOnType[];
  addOnConfigs: ProductAddOnConfigs;
};

export type PouchRenderProductConfig = ProductConfig & { gusset: number };

export type MailerDielineFaceId =
  | 'frontOuterPanel'
  | 'insertEarLeft'
  | 'insertEarRight'
  | 'closurePanelLeft'
  | 'topLid'
  | 'closurePanelRight'
  | 'backDustFlapLeft'
  | 'backPanel'
  | 'backDustFlapRight'
  | 'outerSideLeft'
  | 'wideBorderLeft'
  | 'leftPanel'
  | 'bottomPanel'
  | 'rightPanel'
  | 'wideBorderRight'
  | 'outerSideRight'
  | 'frontDustFlapLeft'
  | 'frontPanel'
  | 'frontDustFlapRight';

export type FoldingCartonFaceId =
  | `outside-${number}`
  | `inside-${number}`
  | 'HL'
  | 'H'
  | 'FR'
  | 'F'
  | 'FL'
  | 'HT2'
  | 'HT1'
  | 'FRT'
  | 'FLT'
  | 'FB2'
  | 'FB1'
  | 'HB'
  | 'HBR'
  | 'FB'
  | 'FBR'
  | 'FRB'
  | 'FLB';

export type ShoppingBagBottomFaceKey = 'sbBottomL' | 'sbBottomR';
export type ShoppingBagStructureFaceKey =
  | 'sbGlueTop'
  | 'sbGlue'
  | 'sbGlueBottom'
  | 'sbBackTop'
  | 'sbBackBottom'
  | 'sbBackBottomL'
  | 'sbBackBottomR'
  | 'sbSideLTop'
  | 'sbFrontTop'
  | 'sbSideRTop'
  | 'sbFrontBottom'
  | 'sbFrontBottomL'
  | 'sbFrontBottomR';
