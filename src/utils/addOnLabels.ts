import type { AddOnType, ProductAddOnConfigs } from '../types';

const definitions = new Map<AddOnType, { label: string; configKey: keyof ProductAddOnConfigs }>([
  ['standard_zipper', { label: 'Standard zipper', configKey: 'zipper' }],
  ['pocket_zipper', { label: 'Pocket zipper', configKey: 'zipper' }],
  ['powder_proof_zipper', { label: 'Powder-proof zipper', configKey: 'zipper' }],
  ['tear_notch', { label: 'Tear notch', configKey: 'tearNotch' }],
  ['round_hang_hole', { label: 'Round hang hole', configKey: 'roundHangHole' }],
  ['euro_hang_hole', { label: 'Euro hang hole', configKey: 'euroHangHole' }],
  ['valve', { label: 'Valve', configKey: 'valve' }],
]);

export function getAddOn(id: AddOnType) {
  return definitions.get(id)!;
}
