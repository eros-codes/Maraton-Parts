import { PatchType } from '../../common/validation/patch-type';
import { CreateBrandDto } from './create-brand.dto';

export class UpdateBrandDto extends PatchType(CreateBrandDto) {}
